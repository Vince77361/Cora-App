import { Injectable, Logger } from '@nestjs/common';
import { Collaboration, CollaborationKind } from '@prisma/client';
import { CollaborationStage } from '@prisma/client';
import { submissionDeadlineJobKeys } from '../../collab/collaborations/collaboration-jobs';
import {
  CollaborationsRepository,
  isPostKeyTaken,
} from '../../collab/collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { TrackingLinksService } from '../../collab/tracking-links';
import { CollaborationEndingsService } from '../../collab/keep/collaboration-endings.service';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { InstagramService } from '../../matching/instagram/instagram.service';
import {
  BlogFeedError,
  BlogFeedPort,
} from '../../core/integrations/blog-feed/blog-feed.port';
import { ExternalServiceError } from '../../core/integrations/http/external-service-error';
import {
  parseSnsPostUrl,
  PostRef,
  SnsPlatform,
  viaSnsMetrics,
} from '../../core/integrations/platform-metrics';
import {
  YoutubeQuotaError,
  YoutubeStatsPort,
  YoutubeVideoNotFoundError,
  type YoutubeVideoStats,
} from '../../core/integrations/youtube';
import { ViewCountPort } from '../../core/integrations/view-count/view-count.port';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { NotificationsService } from '../../core/notifications/notifications.service';
import {
  OwnershipResult,
  SnsMetricsService,
  SnsReadFailedError,
} from '../../matching/sns-metrics';
import { readTerms } from '../../accounts/stores/reward-terms';
import { UsersService } from '../../accounts/users/users.service';
import {
  deliveryAutoConfirmJobKey,
  settleJobKey,
  SNAPSHOT_DAYS,
  snapshotJobKey,
} from './job-keys';
import { isAcceptedLink } from './link-rules';
import { DeliveriesService } from './deliveries.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

// 같은 게시물을 다른 협업에 다시 쓸 수 없는 플랫폼. collaborations_sns_post_key 부분 유일 인덱스의 플랫폼 목록과 같다.
// 쇼츠·블로그는 API로 읽지 않아도(viaSnsMetrics가 아니어도) 재사용을 막는다.
export const POST_KEY_UNIQUE_PLATFORMS: readonly SnsPlatform[] = [
  'INSTAGRAM',
  'TIKTOK',
  'THREADS',
  'YOUTUBE',
  'NAVER_BLOG',
  'TISTORY',
];

// 링크를 제출할 수 있는 단계. 돈이 보관 중일 때(FUNDED)다(kind는 호출하는 쪽의 서명을 지키려고 받는다).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function submittableStage(kind: CollaborationKind): CollaborationStage {
  return 'FUNDED';
}

// 블로그 글(네이버·티스토리)로 해석된 주소인가.
function isBlogPost(
  post: PostRef | null,
): post is PostRef & { platform: 'NAVER_BLOG' | 'TISTORY' } {
  return post?.platform === 'NAVER_BLOG' || post?.platform === 'TISTORY';
}

@Injectable()
export class SubmissionsService {
  private readonly logger = new Logger(SubmissionsService.name);

  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly users: UsersService,
    private readonly creators: CreatorsService,
    private readonly instagram: InstagramService,
    private readonly viewCount: ViewCountPort,
    private readonly snsMetrics: SnsMetricsService,
    private readonly jobs: JobScheduler,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
    private readonly endings: CollaborationEndingsService,
    private readonly deliveries: DeliveriesService,
    private readonly gate: SnsPlatformGate,
    private readonly youtube: YoutubeStatsPort,
    private readonly blogFeed: BlogFeedPort,
    private readonly trackingLinks: TrackingLinksService,
  ) {}

  // 검사 순서: 역할 → 내 협업인가(아니면 404) → 제출할 수 있는 단계 → 링크 형식 → 내 계정의 게시물인가.
  // 응답의 협업 모델은 협업 조회 모듈이 만든다(이 모듈이 그 모듈을 import하면 순환이라, 호출하는 컨트롤러가 이어서 읽는다).
  async submit(
    userId: string,
    collaborationId: string,
    rawUrl: string,
  ): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    if (!collaboration || collaboration.creatorId !== userId) {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    if (collaboration.stage !== submittableStage(collaboration.kind)) {
      throw this.notSubmittable();
    }

    // 기한이 지난 제출은 받지 않는다: 늦게 도는 미제출 환급 작업과 경쟁해 기한 뒤의 링크가 집계에 들어가지 않게.
    const dueAt = collaboration.submitDueAt;
    if (dueAt && this.clock.now().getTime() >= dueAt.getTime()) {
      throw this.notSubmittable();
    }
    const url = rawUrl.trim();
    const { format } = readTerms(collaboration.terms);
    if (!isAcceptedLink(format, url)) {
      throw new AppError('VALIDATION_FAILED', '링크 형식을 확인해 주세요.');
    }
    // 인스타그램·틱톡·스레드 형식은 형식 검사가 이 해석기로 하므로 여기서 null이 될 수 없다. 쇼츠·블로그는 아래에서 해석되지 않으면 거절한다.
    const post = parseSnsPostUrl(url);
    // 쇼츠는 영상 id를 해석해야 영상 읽기·채널 묶기·게시 시각·중복 검사를 할 수 있다. 해석되지 않는 주소(id가 11자가 아니거나
    // youtu.be/id/extra 같은 모양)를 옛 길로 받으면 이 검사를 전부 건너뛰므로 제출 때 거절한다(설계 5.2). 다른 형식의 옛 길은 그대로다.
    if (format === 'SHORTS' && post?.platform !== 'YOUTUBE') {
      throw new AppError('VALIDATION_FAILED', '링크 형식을 확인해 주세요.');
    }
    // 블로그는 글 번호·제목까지 해석돼야 RSS에서 그 글을 찾고 같은 글 재사용을 막을 수 있다. 블로그 홈·목록·카테고리처럼
    // 해석되지 않는 주소는 확인 없이 받으면 이 검사를 전부 건너뛰므로 제출 때 거절한다(쇼츠와 같다, 설계 5.3).
    if (format === 'BLOG' && !isBlogPost(post)) {
      throw new AppError('VALIDATION_FAILED', '링크 형식을 확인해 주세요.');
    }
    const viewPay =
      collaboration.settlementMethod === 'PER_VIEW' ||
      collaboration.settlementMethod === 'FIXED_AND_PER_VIEW';
    // 쇼츠는 영상을 읽어 올린 시각을 보고, 채널은 중복 검사를 지난 뒤에 묶는다(거절된 제출이 채널만 묶어 두지 않게).
    // 블로그는 RSS에서 글을 찾는다. 그 밖은 연결된 계정(프로필 칸이 아니다)의 게시물이어야 한다.
    let youtubeChannelId: string | null = null;
    let trackingLinkFound: boolean | null = null;
    if (post?.platform === 'YOUTUBE') {
      youtubeChannelId = (await this.readShort(post.postKey, collaboration))
        .channelId;
    } else if (isBlogPost(post)) {
      trackingLinkFound = (
        await this.checkBlogPost(userId, post, collaboration)
      ).trackingLinkFound;
    } else {
      await this.assertOwnPost(userId, url, post, { perView: viewPay });
    }
    // 같은 게시물을 다른 협업에 다시 쓸 수 없다(2단계 설계 Ruling 7, 3단계 5.6, 자동 수집 설계). 동시 제출은 아래 P2002가 막는다.
    if (post !== null && POST_KEY_UNIQUE_PLATFORMS.includes(post.platform)) {
      const other = await this.collaborations.findOtherByPostKey(
        post.platform,
        post.postKey,
        collaboration.id,
      );
      if (other) throw this.postAlreadyUsed();
    }
    if (youtubeChannelId !== null) {
      await this.assertOwnChannel(userId, youtubeChannelId);
    }

    const now = this.clock.now();
    // 낼 돈이 없는 오퍼(NONE)는 측정 기간(7일)이 없다. 돈이 있으면 측정 기간이 끝나는 날 정산한다.
    // 조회수 수당이 있으면 그 기간에 조회수를 세고, 고정 현금만 있으면(FIXED) 세지 않고 정산 작업만 올린다.
    const counted = collaboration.settlementMethod !== 'NONE';
    const countingEndsAt = new Date(now.getTime() + SNAPSHOT_DAYS * DAY_MS);
    // 가게 오퍼는 제출이 사장님의 납품 확인을 요청한다(스위치가 켜져 있을 때). 그러면 제공 혜택만 오퍼도 제출로 끝나지 않고
    // COUNTING에서 확인을 기다린다(낼 돈이 없어 countingEndsAt은 비운다). 스위치가 꺼져 있으면 옛 길(제공 혜택만은 제출 즉시 SETTLED)이다.
    const asksDelivery = this.deliveries.requestsOnSubmit(collaboration);
    // 같은 제출이 동시에 와도 조건부 갱신이 한 번만 통과시킨다.
    // 단계 이동·확인 행 만들기(·옛 길의 보관함 줄)는 한 트랜잭션이다: 이동에 진 제출이 행만 남기지 않고, 이긴 제출은 행 없이 COUNTING이 되지 않는다.
    // 작업 큐 등록은 커밋 뒤에 한다(Redis가 느리면 트랜잭션 제한을 넘긴다).
    const patch = {
      submittedUrl: url,
      submittedAt: now,
      platform: post?.platform ?? null,
      postKey: post?.postKey ?? null,
      // 블로그만 값이 있다. 다른 형식은 칸을 건드리지 않는다.
      ...(isBlogPost(post) ? { trackingLinkFound } : {}),
      ...(counted ? { countingEndsAt } : {}),
    };
    const result = await this.collaborations
      .transaction(async (tx) => {
        const advanced = await this.collaborations.advance(
          collaboration.id,
          'FUNDED',
          counted || asksDelivery ? 'COUNTING' : 'SETTLED',
          patch,
          tx,
        );
        if (!advanced) return null;
        if (asksDelivery) {
          return {
            confirmDueAt: await this.deliveries.requestOnSubmit(
              collaboration.id,
              now,
              tx,
            ),
          };
        }
        // 확인 행을 만들지 않은 제공 혜택만 오퍼(스위치가 꺼진 옛 길)는 위 이동이 곧 종료다.
        if (!counted) await this.endings.onEnded(collaboration.id, tx);
        return { confirmDueAt: null };
      })
      .catch((error: unknown) => {
        // 같은 게시물을 동시에 낸 다른 협업이 이겨 부분 유일 인덱스에 지면(P2002) 재사용 금지와 같은 409다.
        if (isPostKeyTaken(error)) throw this.postAlreadyUsed();
        throw error;
      });
    if (!result) throw this.notSubmittable();
    const { confirmDueAt } = result;

    if (counted || confirmDueAt) {
      await this.scheduleAfterSubmit(collaboration, {
        now,
        countingEndsAt,
        viewPay,
        counted,
        confirmDueAt,
      });
    }
    await this.cancelDeadlineJobs(collaboration.id);
    await this.notifySubmitted(collaboration, confirmDueAt);
  }

  // 내 계정의 게시물인지 본다. 공식 API로 읽는 플랫폼(인스타그램·틱톡·스레드)은 연결 계정으로 확인하고,
  // 그 밖(해석 불가)은 지금까지의 조회수 포트로 확인한다. 쇼츠·블로그는 이 길을 타지 않는다. 연결이 없거나 내 것이 아니면 409다.
  // 게이트가 닫힌 플랫폼은 소유 확인 없이 받는다(쇼츠와 같다, 설계 Ruling 3): 연결할 수도 읽을 수도 없다.
  // 인스타그램은 조회수 수당이 있을 때만 연결이 필요하다(3단계 설계 5.2): 수당이 없고 쓸 수 있는 연결도 없으면
  // 소유 확인 없이 받는다(사장님 납품 확인이 방어선). 재연결이 필요한 연결도 수락 조건처럼 연결 없음으로 본다.
  // 그래야 심사 전·옮겨 온 옛 연결의 크리에이터도 고정 현금·혜택만 있는 릴스 협업을 낼 수 있다.
  private async assertOwnPost(
    creatorId: string,
    url: string,
    post: PostRef | null,
    opts: { perView: boolean },
  ): Promise<void> {
    if (post !== null && viaSnsMetrics(post.platform)) {
      if (!this.gate.isOpen(post.platform)) return;
      let ownership: OwnershipResult;
      try {
        ownership = await this.snsMetrics.verifyOwned(creatorId, post);
      } catch (error) {
        // 일시 오류(속도 제한 등)를 "내 게시물 아님"으로 보이면 크리에이터가 엉뚱한 것을 고친다(설계 Ruling 9).
        // 원래 오류는 종류만 서비스가 이미 로그에 남겼고 메시지에 토큰이 있을 수 있어 응답에 싣지 않는다.
        if (error instanceof SnsReadFailedError) {
          throw new AppError(
            'UNAVAILABLE',
            '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
          );
        }
        throw error;
      }
      const optional = post.platform === 'INSTAGRAM' && !opts.perView;
      if (
        optional &&
        (ownership === 'no-connection' || ownership === 'needs-reconnect')
      ) {
        return;
      }
      if (ownership === 'no-connection') {
        throw new AppError(
          'CONFLICT',
          `${this.platformLabel(post.platform)} 계정을 먼저 연결해 주세요.`,
        );
      }
      if (ownership === 'needs-reconnect') {
        throw new AppError(
          'CONFLICT',
          `${this.platformLabel(post.platform)} 계정을 다시 연결해 주세요.`,
        );
      }
      if (ownership === 'not-owned') throw this.notOwnPost();
      return;
    }
    const connection = await this.instagram.getConnection(creatorId);
    if (
      !(await this.viewCount.isOwnedBy(url, {
        instagramHandle: connection?.handle ?? null,
      }))
    ) {
      throw this.notOwnPost();
    }
  }

  // 쇼츠 한 편을 읽는다. 올린 시각이 협업 시작(결제 완료)보다 앞서면 전에 올린 영상을 새로 만든 것처럼 내는 일이라 거절한다.
  // 영상이 없으면 다시 읽어도 같아서 409, 할당량·네트워크 오류는 나중에 다시 하면 되어서 503이다.
  private async readShort(
    videoId: string,
    collaboration: Collaboration,
  ): Promise<YoutubeVideoStats> {
    let video: YoutubeVideoStats;
    try {
      video = await this.youtube.readVideo(videoId);
    } catch (error) {
      if (error instanceof YoutubeVideoNotFoundError) {
        throw new AppError(
          'CONFLICT',
          '영상을 찾지 못했어요. 전체 공개로 올렸는지 확인해 주세요.',
        );
      }
      if (
        error instanceof YoutubeQuotaError ||
        error instanceof ExternalServiceError
      ) {
        throw new AppError(
          'UNAVAILABLE',
          '영상을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
        );
      }
      throw error;
    }
    const startedAt = collaboration.fundedAt;
    if (startedAt && video.publishedAt.getTime() < startedAt.getTime()) {
      throw new AppError(
        'CONFLICT',
        '협업이 시작된 뒤에 올린 영상만 제출할 수 있어요.',
      );
    }
    return video;
  }

  // 블로그 글 한 편을 RSS에서 확인한다(설계 5.3): 프로필에서 본인 확인한 블로그의 글인가 → 글이 RSS에 있는가 → 협업 시작 뒤에 올렸는가.
  // 주인 확인은 네이버만이다. 확인한 아이디가 없거나 티스토리면 받는다: 클릭 수당은 우리 추적 링크로 들어온 클릭만 세므로
  // 남의 글을 내도 돈이 나가지 않는다. 추적 링크가 글에 있는지는 막지 않고 값만 남긴다.
  private async checkBlogPost(
    creatorId: string,
    post: PostRef & { platform: 'NAVER_BLOG' | 'TISTORY' },
    collaboration: Collaboration,
  ): Promise<{ trackingLinkFound: boolean | null }> {
    // postKey는 `{블로그 아이디 또는 티스토리 이름}/{글}` 꼴이고 아이디에는 '/'가 없다(sns-post-url이 보장한다).
    const blogId = post.postKey.slice(0, post.postKey.indexOf('/'));
    if (post.platform === 'NAVER_BLOG') {
      const verified = await this.creators.verifiedNaverBlogId(creatorId);
      if (verified !== null && verified.toLowerCase() !== blogId) {
        throw new AppError(
          'CONFLICT',
          '프로필에서 확인한 블로그의 글만 낼 수 있어요.',
        );
      }
    }
    // 글 본문에서 찾을 이 협업의 추적 링크 code. 링크가 없는 협업(클릭 수당이 없다)은 null이라 찾지 않고 결과도 null로 둔다.
    const needle = await this.trackingLinks.trackingCodeFor(collaboration.id);

    let found: Awaited<ReturnType<BlogFeedPort['findPost']>>;
    try {
      found = await this.blogFeed.findPost(
        { platform: post.platform, blogId },
        post.postKey,
        needle,
      );
    } catch (error) {
      if (error instanceof BlogFeedError) {
        // 시간 초과·5xx는 나중에 다시 하면 된다. RSS가 꺼졌거나(404) 읽을 수 없는 모양이면 크리에이터가 설정을 고쳐야 한다.
        if (error.kind === 'unavailable') {
          throw new AppError(
            'UNAVAILABLE',
            '블로그를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
          );
        }
        throw new AppError(
          'CONFLICT',
          '블로그 RSS를 받을 수 없어요. 블로그 설정에서 RSS 공개를 켜 주세요.',
        );
      }
      throw error;
    }
    if (!found.found) {
      throw new AppError(
        'CONFLICT',
        '블로그 글을 찾지 못했어요. 전체 공개로 올렸는지 확인하고, 방금 올렸다면 몇 분 뒤 다시 제출해 주세요.',
      );
    }
    // 올린 시각이 협업 시작(결제 완료)보다 앞서면 전에 쓴 글을 새로 쓴 것처럼 내는 일이다. 시각을 읽지 못하면 기간을 증명할 수 없어 같이 거절한다.
    const startedAt = collaboration.fundedAt;
    if (
      startedAt &&
      (found.publishedAt === null ||
        found.publishedAt.getTime() < startedAt.getTime())
    ) {
      throw new AppError(
        'CONFLICT',
        '협업이 시작된 뒤에 올린 글만 제출할 수 있어요.',
      );
    }
    // 네이버는 RSS 본문이 잘리고 링크가 벗겨져 어댑터가 containsNeedle을 null("확인 불가")로 준다. 그대로 남긴다.
    return {
      trackingLinkFound: needle === null ? null : found.containsNeedle,
    };
  }

  // 영상의 채널이 이 크리에이터의 채널인지 가른다. 처음 낸 채널을 묶고(BOUND) 이후엔 같은 채널만 받는다.
  private async assertOwnChannel(
    creatorId: string,
    channelId: string,
  ): Promise<void> {
    const result = await this.creators.bindOrMatchChannel(
      creatorId,
      'YOUTUBE',
      channelId,
    );
    if (result === 'MISMATCH') {
      throw new AppError(
        'CONFLICT',
        '처음 제출한 유튜브 채널의 영상만 낼 수 있어요.',
      );
    }
    if (result === 'TAKEN') {
      throw new AppError('CONFLICT', '다른 크리에이터가 이미 쓰는 채널이에요.');
    }
  }

  private platformLabel(platform: PostRef['platform']): string {
    switch (platform) {
      case 'INSTAGRAM':
        return '인스타그램';
      case 'TIKTOK':
        return '틱톡';
      case 'YOUTUBE':
        return '유튜브';
      case 'NAVER_BLOG':
      case 'TISTORY':
        return '블로그';
      default:
        return '스레드';
    }
  }

  private postAlreadyUsed(): AppError {
    return new AppError('CONFLICT', '이미 다른 협업에 쓰인 게시물이에요.');
  }

  private notOwnPost(): AppError {
    return new AppError('CONFLICT', '내 계정의 게시물만 제출할 수 있어요.');
  }

  // 제출 커밋 뒤의 작업을 올린다: 돈이 있으면 집계 작업(조회수 8번과 정산 한 번), 납품 확인을 요청했으면 48시간 뒤의 자동 확인 한 번.
  // 조회수 수당이 없으면(고정 현금만) 조회수 작업 없이 정산 한 번만 올린다.
  // 올리지 못하면 단계를 FUNDED로 되돌려(확인 행도 지운다) 크리에이터가 다시 제출할 수 있게 한다
  // (COUNTING인데 작업이 없으면 아무도 정산·확인하지 않는다).
  private async scheduleAfterSubmit(
    collaboration: Collaboration,
    p: {
      now: Date;
      countingEndsAt: Date;
      viewPay: boolean;
      counted: boolean;
      confirmDueAt: Date | null;
    },
  ): Promise<void> {
    const keys: string[] = [];
    try {
      if (p.counted) {
        await this.scheduleMeasurement(
          collaboration.id,
          p.now,
          p.countingEndsAt,
          SNAPSHOT_DAYS,
          keys,
          p.viewPay,
        );
      }
      if (p.confirmDueAt) {
        keys.push(deliveryAutoConfirmJobKey(collaboration.id));
        await this.deliveries.scheduleAutoConfirm(
          collaboration.id,
          p.confirmDueAt,
        );
      }
    } catch (error) {
      await this.undoSubmission(collaboration.id, keys, 'COUNTING', 'FUNDED');
      throw error;
    }
  }

  // 측정 기간 동안의 작업: 조회수 읽기(0일째부터 마지막 날까지 하루 간격)와 기간이 끝나는 시각의 정산 한 번.
  // 올린 작업의 키는 keys에 쌓는다(중간에 실패하면 호출한 쪽이 이 키들을 지운다).
  private async scheduleMeasurement(
    collaborationId: string,
    now: Date,
    countingEndsAt: Date,
    days: number,
    keys: string[],
    viewPay = true,
  ): Promise<void> {
    for (let day = 0; viewPay && day <= days; day += 1) {
      const key = snapshotJobKey(collaborationId, day);
      keys.push(key);
      await this.jobs.schedule(
        'view-snapshot',
        { collaborationId, dayIndex: day },
        new Date(now.getTime() + day * DAY_MS),
        key,
      );
    }
    const settleKey = settleJobKey(collaborationId);
    keys.push(settleKey);
    await this.jobs.schedule(
      'settle',
      { collaborationId },
      countingEndsAt,
      settleKey,
    );
  }

  // 제출을 되돌린다: 올린 작업을 지우고 단계를 제출 전으로 돌린다. 되돌리는 일이 실패해도 처음의 오류를 가리지 않는다
  // (호출한 쪽이 처음의 오류를 던진다): 되돌림의 실패는 로그로만 남기고, 크리에이터에게는 처음의 원인이 보인다.
  private async undoSubmission(
    collaborationId: string,
    keys: string[],
    from: CollaborationStage,
    to: CollaborationStage,
  ): Promise<void> {
    for (const key of keys) {
      try {
        await this.jobs.cancel(key);
      } catch (error) {
        this.logger.warn(
          `제출을 되돌리다 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    try {
      // 단계를 돌리는 것과 확인 행을 지우는 것은 한 트랜잭션이다(돌렸는데 대기 행만 남거나, 행만 지워지지 않게).
      const reverted = await this.collaborations.transaction(async (tx) => {
        const done = await this.collaborations.advance(
          collaborationId,
          from,
          to,
          {
            submittedUrl: null,
            submittedAt: null,
            platform: null,
            postKey: null,
            trackingLinkFound: null,
            countingEndsAt: null,
          },
          tx,
        );
        // 확인 행은 가게 오퍼의 COUNTING 제출에만 있다.
        if (done && from === 'COUNTING') {
          await this.deliveries.removeOnUndo(collaborationId, tx);
        }
        return done;
      });
      // 그사이 단계가 바뀌었다면(멈춤 등) 0행이다. 던지지 않으니 기록을 남긴다.
      if (!reverted) {
        this.logger.warn(
          `제출을 되돌리지 못했어요(${from} → ${to}): 그사이 단계가 바뀌었어요.`,
        );
      }
    } catch (error) {
      this.logger.error(
        `제출을 되돌리지 못했어요(${from} → ${to}): ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 제출했으니 미제출 환급과 기한 알림은 필요 없다. 지우지 못해도 처리기가 단계를 보고 아무 일도 하지 않는다.
  private async cancelDeadlineJobs(collaborationId: string): Promise<void> {
    for (const key of submissionDeadlineJobKeys(collaborationId)) {
      try {
        await this.jobs.cancel(key);
      } catch (error) {
        this.logger.warn(
          `제출 기한 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
  }

  // 이미 저장된 제출은 알림 때문에 500이 되면 안 된다(원장 판단 R22).
  // 납품 확인을 요청한 가게 오퍼(confirmDueAt이 있다)는 CONTENT_SUBMITTED 대신 DELIVERY_CONFIRM_REQUESTED("{M월 D일 HH시}까지 확인해 주세요")를 보낸다.
  private async notifySubmitted(
    collaboration: Collaboration,
    confirmDueAt: Date | null = null,
  ): Promise<void> {
    try {
      let actor: Awaited<ReturnType<CreatorsService['getActor']>> = null;
      try {
        actor = await this.creators.getActor(collaboration.creatorId);
      } catch {
        actor = null;
      }
      const base = {
        userId: collaboration.commissionerId,
        role: 'STORE',
        actor: actor ?? {
          userId: collaboration.creatorId,
          name: '크리에이터',
          photoPath: null,
        },
        target: { kind: 'COLLABORATION', id: collaboration.id },
      } as const;
      if (confirmDueAt) {
        await this.notifications.notify({
          ...base,
          kind: 'DELIVERY_CONFIRM_REQUESTED',
          params: { dueAt: confirmDueAt.getTime() },
          dedupeKey: `delivery-requested:${collaboration.id}`,
        });
      } else {
        await this.notifications.notify({
          ...base,
          kind: 'CONTENT_SUBMITTED',
          dedupeKey: `submitted:${collaboration.id}`,
        });
      }
    } catch (error) {
      this.logger.warn(
        `콘텐츠 제출 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  private notSubmittable(): AppError {
    return new AppError(
      'CONFLICT',
      '이미 제출했거나 지금은 제출할 수 없는 협업이에요.',
    );
  }
}

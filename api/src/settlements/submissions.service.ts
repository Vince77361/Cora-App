import { Injectable, Logger } from '@nestjs/common';
import { Collaboration, CollaborationKind } from '@prisma/client';
import { CollaborationStage } from '@prisma/client';
import { submissionDeadlineJobKeys } from '../collaborations/collaboration-jobs';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { Clock } from '../common/clock';
import { CollaborationEndingsService } from '../keep/collaboration-endings.service';
import { readSnapshot } from '../contracts/contract-snapshot';
import { AppError } from '../common/errors/app-error';
import { CreatorsService } from '../creators/creators.service';
import { InstagramService } from '../instagram/instagram.service';
import { parseSnsPostUrl, PostRef } from '../integrations/platform-metrics';
import { ViewCountPort } from '../integrations/view-count/view-count.port';
import { JobScheduler } from '../jobs/job-scheduler';
import { NotificationsService } from '../notifications/notifications.service';
import { SnsMetricsService } from '../sns-metrics/sns-metrics.service';
import { viaSnsMetrics } from '../sns-metrics/via-sns-metrics';
import { readTerms } from '../stores/reward-terms';
import { UsersService } from '../users/users.service';
import {
  brandHaltJobKey,
  settleFixedJobKey,
  settleJobKey,
  SNAPSHOT_DAYS,
  snapshotJobKey,
} from './job-keys';
import { isAcceptedLink } from './link-rules';
import { SettlementsRepository } from './settlements.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

// 링크를 제출할 수 있는 단계. 가게 오퍼는 돈이 보관 중일 때(FUNDED), 브랜드 계약은 검토가 끝난 뒤(APPROVED)다.
export function submittableStage(kind: CollaborationKind): CollaborationStage {
  return kind === 'STORE_OFFER' ? 'FUNDED' : 'APPROVED';
}

@Injectable()
export class SubmissionsService {
  private readonly logger = new Logger(SubmissionsService.name);

  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly repository: SettlementsRepository,
    private readonly users: UsersService,
    private readonly creators: CreatorsService,
    private readonly instagram: InstagramService,
    private readonly viewCount: ViewCountPort,
    private readonly snsMetrics: SnsMetricsService,
    private readonly jobs: JobScheduler,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
    private readonly endings: CollaborationEndingsService,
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
    if (collaboration.kind === 'BRAND_CONTRACT') {
      await this.submitBrand(collaboration, rawUrl);
      return;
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
    // 해석하지 못한 주소는 platform·postKey를 비우고 제출은 막지 않는다(링크 형식 검사는 위에서 끝났다).
    const post = parseSnsPostUrl(url);
    // 연결된 계정(프로필 칸이 아니다)의 게시물이어야 한다. 쇼츠 같은 곳은 연결이 없어도 된다.
    await this.assertOwnPost(userId, url, post);

    const now = this.clock.now();
    // 낼 돈이 없는 오퍼(NONE)만 제출로 바로 끝난다. 돈이 있으면 측정 기간(7일)이 끝나는 날 정산한다.
    // 조회수 수당이 있으면 그 기간에 조회수를 세고, 고정 현금만 있으면(FIXED) 세지 않고 정산 작업만 올린다.
    const counted = collaboration.settlementMethod !== 'NONE';
    const viewPay =
      collaboration.settlementMethod === 'PER_VIEW' ||
      collaboration.settlementMethod === 'FIXED_AND_PER_VIEW';
    const countingEndsAt = new Date(now.getTime() + SNAPSHOT_DAYS * DAY_MS);
    // 같은 제출이 동시에 와도 조건부 갱신이 한 번만 통과시킨다.
    // 식사권만 있는 오퍼는 이 제출로 바로 SETTLED가 되므로, 단계 이동과 보관함 줄 만들기를 한 트랜잭션으로 묶는다.
    const patch = {
      submittedUrl: url,
      submittedAt: now,
      platform: post?.platform ?? null,
      postKey: post?.postKey ?? null,
      ...(counted ? { countingEndsAt } : {}),
    };
    const moved = counted
      ? await this.collaborations.advance(
          collaboration.id,
          'FUNDED',
          'COUNTING',
          patch,
        )
      : await this.collaborations.transaction(async (tx) => {
          const settled = await this.collaborations.advance(
            collaboration.id,
            'FUNDED',
            'SETTLED',
            patch,
            tx,
          );
          if (settled) await this.endings.onEnded(collaboration.id, tx);
          return settled;
        });
    if (!moved) throw this.notSubmittable();

    if (counted) {
      await this.startCounting(collaboration, now, countingEndsAt, viewPay);
    }
    await this.cancelDeadlineJobs(collaboration.id);
    await this.notifySubmitted(collaboration);
  }

  // 브랜드 계약의 링크 제출: APPROVED → PUBLISHED. 형식은 협업의 terms 칸(브랜드는 비어 있다)이 아니라 계약의 조건 사본에서 읽는다.
  // 성과 추가가 없으면 게시한 날 + 지급 조건(7·14일)에 settle-fixed 작업을 올린다. 성과 추가가 있으면 그 기간(7·14일) 동안 조회수를 읽는
  // 작업(0일째는 지금, 이후 하루 간격)과 기간이 끝나는 날의 settle 작업을 올린다: 가게 오퍼의 측정과 같은 길이고 기간만 다르다.
  // 연결 계정의 게시물인지는 조회수를 읽을 때만 중요해서 성과 추가가 있을 때만 본다.
  // 측정이 끝나는 시각(= 지급 시각)은 collaborations.countingEndsAt에 적어 협업 모델이 그대로 내려 준다.
  // 작업을 올리지 못하면 제출을 되돌린다: 작업 없는 PUBLISHED로 두면 돈이 보관된 채 아무도 정산하지 않는다.
  private async submitBrand(
    collaboration: Collaboration,
    rawUrl: string,
  ): Promise<void> {
    const snapshot = readSnapshot(
      await this.repository.findConcludedContractSnapshot(collaboration.id),
    );
    const url = rawUrl.trim();
    if (!isAcceptedLink(snapshot.format, url)) {
      throw new AppError('VALIDATION_FAILED', '링크 형식을 확인해 주세요.');
    }
    const post = parseSnsPostUrl(url);
    if (snapshot.performance) {
      await this.assertOwnPost(collaboration.creatorId, url, post);
    }

    const now = this.clock.now();
    const countingEndsAt = new Date(
      now.getTime() + snapshot.payoutDays * DAY_MS,
    );
    // 같은 제출이 동시에 와도 조건부 갱신이 한 번만 통과시킨다.
    const moved = await this.collaborations.advance(
      collaboration.id,
      'APPROVED',
      'PUBLISHED',
      {
        submittedUrl: url,
        submittedAt: now,
        platform: post?.platform ?? null,
        postKey: post?.postKey ?? null,
        countingEndsAt,
      },
    );
    if (!moved) throw this.notSubmittable();

    const keys: string[] = [];
    try {
      if (snapshot.performance) {
        await this.scheduleMeasurement(
          collaboration.id,
          now,
          countingEndsAt,
          snapshot.payoutDays,
          keys,
        );
      } else {
        keys.push(settleFixedJobKey(collaboration.id));
        await this.jobs.schedule(
          'settle-fixed',
          { collaborationId: collaboration.id },
          countingEndsAt,
          keys[0],
        );
      }
    } catch (error) {
      await this.undoSubmission(
        collaboration.id,
        keys,
        'PUBLISHED',
        'APPROVED',
      );
      throw error;
    }
    await this.cancelBrandHaltCheck(collaboration.id);
    await this.notifySubmitted(collaboration);
  }

  // 내 계정의 게시물인지 본다. 공식 API로 읽는 플랫폼(인스타그램은 아직 옛 길)은 연결 계정으로 확인하고,
  // 그 밖(인스타그램·블로그·해석 불가)은 지금까지의 조회수 포트로 확인한다. 연결이 없거나 내 것이 아니면 같은 문구의 409다.
  private async assertOwnPost(
    creatorId: string,
    url: string,
    post: PostRef | null,
  ): Promise<void> {
    if (post !== null && viaSnsMetrics(post.platform)) {
      const ownership = await this.snsMetrics.verifyOwned(creatorId, post);
      if (ownership !== 'owned') throw this.notOwnPost();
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

  private notOwnPost(): AppError {
    return new AppError('CONFLICT', '내 계정의 게시물만 제출할 수 있어요.');
  }

  // 링크가 올라왔으니 60일 점검은 필요 없다. 지우지 못해도 처리기가 단계를 보고 아무 일도 하지 않는다.
  private async cancelBrandHaltCheck(collaborationId: string): Promise<void> {
    try {
      await this.jobs.cancel(brandHaltJobKey(collaborationId));
    } catch (error) {
      this.logger.warn(
        `60일 점검 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 집계 작업을 올린다: 조회수 8번(0일째는 지금, 이후 하루 간격)과 정산 한 번.
  // 조회수 수당이 없으면(고정 현금만) 조회수 작업 없이 정산 한 번만 올린다.
  // 올리지 못하면 단계를 FUNDED로 되돌려 크리에이터가 다시 제출할 수 있게 한다
  // (COUNTING인데 작업이 없으면 아무도 정산하지 않는다).
  private async startCounting(
    collaboration: Collaboration,
    now: Date,
    countingEndsAt: Date,
    viewPay: boolean,
  ): Promise<void> {
    const keys: string[] = [];
    try {
      await this.scheduleMeasurement(
        collaboration.id,
        now,
        countingEndsAt,
        SNAPSHOT_DAYS,
        keys,
        viewPay,
      );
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
      const reverted = await this.collaborations.advance(
        collaborationId,
        from,
        to,
        {
          submittedUrl: null,
          submittedAt: null,
          platform: null,
          postKey: null,
          countingEndsAt: null,
        },
      );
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
  private async notifySubmitted(collaboration: Collaboration): Promise<void> {
    try {
      let actor: Awaited<ReturnType<CreatorsService['getActor']>> = null;
      try {
        actor = await this.creators.getActor(collaboration.creatorId);
      } catch {
        actor = null;
      }
      await this.notifications.notify({
        userId: collaboration.commissionerId,
        role: collaboration.kind === 'BRAND_CONTRACT' ? 'BRAND' : 'STORE',
        kind: 'CONTENT_SUBMITTED',
        actor: actor ?? {
          userId: collaboration.creatorId,
          name: '크리에이터',
          photoPath: null,
        },
        target: { kind: 'COLLABORATION', id: collaboration.id },
        dedupeKey: `submitted:${collaboration.id}`,
      });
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

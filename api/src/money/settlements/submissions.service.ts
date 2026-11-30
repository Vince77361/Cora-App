import { Injectable, Logger } from '@nestjs/common';
import { Collaboration, CollaborationKind } from '@prisma/client';
import { CollaborationStage } from '@prisma/client';
import { submissionDeadlineJobKeys } from '../../collab/collaborations/collaboration-jobs';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { CollaborationEndingsService } from '../../collab/keep/collaboration-endings.service';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { InstagramService } from '../../matching/instagram/instagram.service';
import {
  parseSnsPostUrl,
  PostRef,
} from '../../core/integrations/platform-metrics';
import { ViewCountPort } from '../../core/integrations/view-count/view-count.port';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { SnsMetricsService } from '../../matching/sns-metrics/sns-metrics.service';
import { viaSnsMetrics } from '../../matching/sns-metrics/via-sns-metrics';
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

// 링크를 제출할 수 있는 단계. 돈이 보관 중일 때(FUNDED)다(kind는 호출하는 쪽의 서명을 지키려고 받는다).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function submittableStage(kind: CollaborationKind): CollaborationStage {
  return 'FUNDED';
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
    // 해석하지 못한 주소는 platform·postKey를 비우고 제출은 막지 않는다(링크 형식 검사는 위에서 끝났다).
    const post = parseSnsPostUrl(url);
    // 연결된 계정(프로필 칸이 아니다)의 게시물이어야 한다. 쇼츠 같은 곳은 연결이 없어도 된다.
    await this.assertOwnPost(userId, url, post);

    const now = this.clock.now();
    // 낼 돈이 없는 오퍼(NONE)는 측정 기간(7일)이 없다. 돈이 있으면 측정 기간이 끝나는 날 정산한다.
    // 조회수 수당이 있으면 그 기간에 조회수를 세고, 고정 현금만 있으면(FIXED) 세지 않고 정산 작업만 올린다.
    const counted = collaboration.settlementMethod !== 'NONE';
    const viewPay =
      collaboration.settlementMethod === 'PER_VIEW' ||
      collaboration.settlementMethod === 'FIXED_AND_PER_VIEW';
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
      ...(counted ? { countingEndsAt } : {}),
    };
    const result = await this.collaborations.transaction(async (tx) => {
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

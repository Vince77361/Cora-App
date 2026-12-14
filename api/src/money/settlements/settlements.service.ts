import { Injectable, Logger } from '@nestjs/common';
import {
  Collaboration,
  CollaborationStage,
  Payout,
  Prisma,
  Settlement,
  SettlementConfirmer,
} from '@prisma/client';
import {
  CollaborationPatch,
  CollaborationsRepository,
} from '../../collab/collaborations/collaborations.repository';
import {
  Posting,
  postingsForForcedPayout,
  postingsForForcedRefund,
  postingsForSettlement,
} from '../ledger/ledger-postings';
import { LedgerService } from '../ledger/ledger.service';
import { Clock } from '../../core/common/clock';
import { CountUnit, countUnitOfTerms } from '../../core/common/count-unit';
import { CollaborationEndingsService } from '../../collab/keep/collaboration-endings.service';
import { TrackingLinksService } from '../../collab/tracking-links';
import { hasViewPay } from '../../accounts/stores/reward-terms';
import { InstagramService } from '../../matching/instagram/instagram.service';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { ExternalServiceError } from '../../core/integrations/http/external-service-error';
import {
  PostMetrics,
  viaSnsMetrics,
} from '../../core/integrations/platform-metrics';
import {
  YoutubeQuotaError,
  YoutubeStatsPort,
  YoutubeVideoNotFoundError,
} from '../../core/integrations/youtube';
import {
  ViewCountPort,
  ViewCountUnavailableError,
} from '../../core/integrations/view-count/view-count.port';
import { JobRunContext, JobScheduler } from '../../core/jobs/job-scheduler';
import { NotificationsService } from '../../core/notifications/notifications.service';
import {
  buildSnapshotMetrics,
  postRefOf,
  SnsMetricsService,
} from '../../matching/sns-metrics';
import {
  evidenceHaltJobKey,
  forcePayoutKey,
  forcePayoutRefundKey,
  haltedNoticeKey,
  settleJobKey,
  settlePayoutKey,
  settleRefundKey,
  MAX_SNAPSHOT_DAYS,
  snapshotJobKey,
  VIEW_COUNT_HALT_REASON,
} from './job-keys';
import { measurementDaysOf, measurementStageOf } from './measurement';
import { VIEW_REPORT_POLICY } from '../../core/common/collaboration-policy';
import { assertEscrowMatches } from './escrow-check';
import { PayoutsService } from './payouts.service';
import { RefundsService } from './refunds.service';
import { SettlementFinishService } from './settlement-finish.service';
import { pickFinalViews, settleReward } from './settlement-math';
import { rewardOf, SettlementReward } from './settlement-reward';
import { SettlementsRepository } from './settlements.repository';
import { isViewCountUnreadable } from './unreadable-rule';
import { DeliveriesService } from './deliveries.service';
import { ViewReportService } from './view-report.service';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SettlementsService {
  private readonly logger = new Logger(SettlementsService.name);

  constructor(
    private readonly repository: SettlementsRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly instagram: InstagramService,
    private readonly viewCount: ViewCountPort,
    private readonly snsMetrics: SnsMetricsService,
    private readonly jobs: JobScheduler,
    private readonly operatorAlert: OperatorAlertPort,
    private readonly notifications: NotificationsService,
    private readonly ledger: LedgerService,
    private readonly payouts: PayoutsService,
    private readonly refunds: RefundsService,
    private readonly finisher: SettlementFinishService,
    private readonly viewReport: ViewReportService,
    private readonly endings: CollaborationEndingsService,
    private readonly clock: Clock,
    private readonly deliveries: DeliveriesService,
    private readonly youtube: YoutubeStatsPort,
    private readonly trackingLinks: TrackingLinksService,
  ) {}

  // 크리에이터의 정산 내역(지갑)이 읽는 값. 쓰지 않는다.
  payoutsOfCreator(creatorId: string): Promise<Payout[]> {
    return this.repository.listPayoutsForCreator(creatorId);
  }

  settlementsOf(collaborationIds: string[]): Promise<Map<string, Settlement>> {
    return this.repository.settlementsFor(collaborationIds);
  }

  // view-snapshot 작업: 그날의 조회수를 읽어 저장한다. 같은 날 작업이 다시 돌아도 한 번만 읽고 한 줄만 남는다.
  // 가장 최근 세 줄이 모두 null이면(읽지 못한 날이 연속 3일) 멈추지 않고 크리에이터에게 인사이트 캡처를 요청한다
  // (캡처가 기한까지 오지 않으면 evidence-missing-halt 작업이 멈춘다).
  // 마지막 시도에서 읽기가 예상 밖의 오류로 실패하면 던지지 않고 null로 저장한다: 날이 줄 없이 빠지지 않게(3일 규칙은 날을 센다).
  async takeSnapshot(
    collaborationId: string,
    dayIndex: number,
    context?: JobRunContext,
  ): Promise<void> {
    const collaboration = await this.collaborations.findById(collaborationId);
    if (!collaboration) return;
    // 멈추는 도중에 죽었다면 남은 단계(작업 취소, 알림)를 마친다. 이미 한 일은 같은 키라 그대로다.
    if (isViewCountHalt(collaboration)) {
      await this.finishHalt(collaboration);
      return;
    }
    if (collaboration.stage !== measurementStageOf(collaboration.kind)) return;
    // 조회수 수당이 없는 협업은 조회수를 세지 않는다(운영 재개가 남긴 작업이 돌아도 아무 일 없다).
    if (!hasViewPay(await rewardOf(collaboration, this.repository))) return;
    // 계산이 이미 만들어졌다면(확인 전) 측정은 끝난 것이다: 늦게 도는 마지막 날 작업이 확인을 기다리는 협업을 멈추지 않게 한다.
    if (await this.repository.findSettlement(collaboration.id)) return;

    await this.ensureSnapshot(collaboration, dayIndex, context);
    if (await this.isUnreadable(collaboration, false)) {
      await this.requestEvidenceOrAlert(collaboration);
    }
  }

  // 읽지 못한 날이 이어질 때 크리에이터에게 인사이트 캡처를 요청한다. 단, 클릭으로 세는 블로그 협업에는 캡처할 화면이 없다:
  // 그 협업이 읽지 못한 날을 만드는 것은 우리 DB를 사흘 연속 읽지 못했을 때뿐이라 크리에이터가 할 일이 아니다.
  // 대신 운영자에게 알린다(캡처가 안 오면 기한 작업이 협업을 멈추고, 그때도 운영자에게 알린다).
  private async requestEvidenceOrAlert(
    collaboration: Collaboration,
  ): Promise<void> {
    if (countUnitOfTerms(collaboration.terms) !== 'CLICK') {
      await this.viewReport.requestEvidence(collaboration);
      return;
    }
    await this.operatorAlert.alert({
      subject: '블로그 클릭 수를 사흘 연속 읽지 못했어요. 확인해 주세요.',
      body: `협업 ID: ${collaboration.id}`,
    });
  }

  // settle 작업: 7일 집계가 끝난 협업의 정산을 "계산 만들기"와 "확인 완료"로 나눈다.
  // - 조회수 수당이 없는 협업(고정 현금만)은 확인할 자료가 없어 한 걸음에 확정한다(NOT_NEEDED).
  // - 조회수 수당이 있는 협업은 계산(정산 행 UNCONFIRMED)만 만들고 알린다. 장부·단계·지급·환급은 확인 완료(ViewReportService.confirm)가 한다.
  // 같은 작업이 몇 번 돌아도 지급·환급·알림은 한 번씩만 일어난다. key는 장부의 중복 방지 키다('settle:' + 협업 id).
  // 커밋(정산 행, 장부, 단계, 지급·환급 행)은 한 트랜잭션이고, 그 뒤 단계는 정산 행을 보고 이어서 한다.
  // 그래서 커밋 뒤에 죽어 다시 돌 때는 단계가 이미 SETTLED여도 남은 단계를 마친다.
  async settle(
    collaborationId: string,
    key: string,
    context?: JobRunContext,
  ): Promise<void> {
    const collaboration = await this.collaborations.findById(collaborationId);
    if (!collaboration) return;
    // 조회수를 읽지 못해 멈추는 도중에 죽었다면 남은 정리(작업 취소, 알림)를 마친다.
    if (isViewCountHalt(collaboration)) {
      await this.finishHalt(collaboration);
      return;
    }
    if (collaboration.stage === measurementStageOf(collaboration.kind)) {
      // 정산 관문(설계 4.3): 납품 확인이 끝난 협업만 계산·정산으로 간다. 기한이 지난 대기는 여기서 자동 확인하고, 기한 전이면 던져 큐가
      // 다시 시도한다. 이의가 걸린 협업은 돈을 옮기지 않고 조용히 끝낸다(운영 재개로 단계가 COUNTING으로 돌아와도 막는다).
      // 이미 만들어진 계산(캡처 자료)을 이어서 알리는 길보다 먼저 본다: 확인 전에는 어떤 길도 돈 쪽으로 가지 않게 한다.
      if (
        (await this.deliveries.assertDeliveryConfirmed(
          collaborationId,
          context,
        )) === 'blocked'
      ) {
        return;
      }
      // 계산이 이미 있으면(확인 전) 다시 만들지 않고 알림 단계만 이어서 한다.
      const existing = await this.repository.findSettlement(collaborationId);
      if (existing && existing.status !== 'CONFIRMED') {
        await this.viewReport.announceCalculation(collaborationId);
        return;
      }
      const outcome = await this.settleCounting(collaboration, key, context);
      if (outcome === 'calculated') {
        await this.viewReport.announceCalculation(collaborationId);
        return;
      }
      // 'waiting'(캡처를 기다림)과 'halted', 'gone'은 여기서 할 일이 없다.
      if (outcome !== 'settled') return;
    } else if (collaboration.stage !== 'SETTLED') {
      return;
    }
    const settlement = await this.repository.findSettlement(collaborationId);
    if (settlement && settlement.status === 'CONFIRMED') {
      await this.finisher.finish(collaboration, settlement, context);
    }
  }

  private async settleCounting(
    collaboration: Collaboration,
    key: string,
    context?: JobRunContext,
  ): Promise<'settled' | 'calculated' | 'waiting' | 'halted' | 'gone'> {
    // settle이 이미 관문을 지났지만, 이 함수가 돈(고정 현금 한 걸음 정산)과 계산 만들기로 가는 유일한 문이라 여기서도 막는다:
    // 앞 호출이 어떻게 바뀌어도 확인 전에는 장부 줄도 계산도 만들지 않는다(행은 한쪽으로만 가서 한 번 더 읽어도 비용뿐이다).
    if (
      (await this.deliveries.assertDeliveryConfirmed(
        collaboration.id,
        context,
      )) === 'blocked'
    ) {
      return 'halted';
    }
    const reward = await rewardOf(collaboration, this.repository);
    const measuring = measurementStageOf(collaboration.kind);
    const lastDay = measurementDaysOf(collaboration);
    // 조회수 수당이 없는 협업(고정 현금만)은 조회수를 읽지 않고 측정 기간이 끝나는 날 고정 현금으로 정산한다.
    // 스냅샷이 없어 아래의 3일 실패 규칙을 보면 안 된다(거짓으로 멈춘다).
    if (!hasViewPay(reward)) {
      const fixed = await this.repository.transaction<'settled', 'gone'>(
        async (tx, rollback) => {
          const committed = await this.commitSettlement(
            tx,
            collaboration,
            measuring,
            (escrow) => planFixed(reward, escrow),
            key,
            { confirmedBy: 'NOT_NEEDED' },
          );
          return committed ? 'settled' : rollback('gone');
        },
      );
      return fixed === 'settled' ? 'settled' : 'gone';
    }
    // 마지막 날(가게 오퍼 7일째, 브랜드 계약 7·14일째) 줄이 없으면 이 자리에서 읽는다: 같은 시각의 마지막 날 작업과 이 작업의 실행 순서에 기대지 않는다
    // (같은 날 줄은 유일 제약이 하나만 남긴다).
    await this.ensureSnapshot(collaboration, lastDay, context);
    // 마지막 날 작업이 먼저 돌았다면 그 작업이 했을 판정을 여기서도 한다: 마지막 3일을 읽지 못했는데 그 전 값으로 정산하면 안 된다.
    // 정산 시점에는 마지막 3일의 작업이 이미 끝났어야 하므로, 줄이 없는 날도 읽지 못한 날로 센다.
    if (await this.isUnreadable(collaboration, true)) {
      // 연결 계정의 조회수를 믿을 수 없다. 캡처를 요청하고(이미 보냈다면 같은 키라 그대로다),
      // 캡처가 와 있으면 그 조회수로 계산을 만든다. 없으면 기간이 끝난 뒤 3일까지 기다리고, 그때까지 없으면 멈춘다.
      await this.requestEvidenceOrAlert(collaboration);
      const evidence = await this.repository.findEvidence(collaboration.id);
      if (!evidence) {
        await this.scheduleEvidenceHalt(collaboration);
        return 'waiting';
      }
      const fromCapture = await this.viewReport.createCalculation(
        collaboration.id,
        { statedViews: evidence.statedViews },
      );
      return fromCapture === 'gone' ? 'gone' : 'calculated';
    }
    const snapshots = await this.repository.listSnapshots(collaboration.id);
    const finalViews = pickFinalViews(snapshots, lastDay);
    // 읽은 값이 하나도 없다(위 판정에 걸리기 전의 경우): 0으로 정산하지 않고 멈춘다.
    if (finalViews === null) {
      await this.halt(collaboration);
      return 'halted';
    }
    // 계산만 만든다. 돈은 확인 완료 때 움직인다.
    const created = await this.viewReport.createCalculation(collaboration.id);
    return created === 'gone' ? 'gone' : 'calculated';
  }

  // 정산의 커밋 부분(단계, 정산 행, 장부, 지급·환급 행)을 호출한 쪽의 트랜잭션 안에서 한다.
  // 조회수 정산(작업)과 운영 명령(조회수로 재개, 강제 지급)이 같은 길을 쓰므로, 장부 키와 돈 행 키가 같아 어느 길로든 한 번만 정산된다.
  // 조건부 갱신이 먼저다: 동시에 도는 같은 작업이나 명령 가운데 하나만 통과한다. 졌으면 null이고 호출한 쪽이 되돌린다.
  // plan은 에스크로 잔액을 받아 지급·환급을 정한다(같은 트랜잭션에서 읽어, 읽은 뒤 장부가 바뀌지 않게 한다).
  private async commitSettlement(
    tx: Prisma.TransactionClient,
    collaboration: Collaboration,
    from: CollaborationStage,
    plan: (escrow: number) => {
      finalViews: number | null;
      payout: number;
      refund: number;
      fixedCash: number;
      viewPay: number;
    },
    key: string,
    options: {
      // 확인 완료를 한 쪽. 이 길(한 걸음 정산)은 확인할 자료가 없거나 운영자가 정한 것이라 NOT_NEEDED·OPERATOR다.
      confirmedBy: SettlementConfirmer;
      patch?: CollaborationPatch;
      payoutKey?: string;
      refundKey?: string;
      // 지급·환급이 정산이 아니라 운영 명령의 몫일 때의 장부 줄. 기본은 일반 정산의 줄이다.
      postings?: (p: { payout: number; refund: number }) => Posting[];
    },
  ): Promise<{ payout: number; refund: number } | null> {
    const now = this.clock.now();
    if (
      !(await this.collaborations.advance(
        collaboration.id,
        from,
        'SETTLED',
        options.patch ?? {},
        tx,
      ))
    ) {
      return null;
    }
    // 협업이 끝났으니 양쪽 보관함 줄을 같은 트랜잭션에서 만든다(이 안의 어느 단계가 실패해도 함께 되돌아간다).
    // settle 작업, 운영 명령 resume-settlement·force-payout이 모두 이 길을 지난다.
    await this.endings.onEnded(collaboration.id, tx);
    const escrow = await this.ledger.escrowBalance(collaboration.id, tx);
    const { finalViews, payout, refund, fixedCash, viewPay } = plan(escrow);
    const created = await this.repository.createSettlement(
      {
        collaborationId: collaboration.id,
        finalViews,
        payoutAmount: payout,
        refundAmount: refund,
        fixedCashAmount: fixedCash,
        viewPayAmount: viewPay,
        status: 'CONFIRMED',
        calculatedAt: now,
        confirmDueAt: null,
        settledAt: now,
        confirmedAt: now,
        confirmedBy: options.confirmedBy,
      },
      tx,
    );
    if (!created) return null;
    const posted = await this.ledger.post(
      collaboration.id,
      (options.postings ?? postingsForSettlement)({ payout, refund }),
      key,
      tx,
    );
    if (posted === 'duplicate') {
      // 정산 행이 없는데 정산 장부가 있다면 상태가 어긋난 것이다. 조용히 넘기지 않고 되돌려 드러낸다.
      throw new Error('정산 전인 협업에 정산 장부 줄이 이미 있어요.');
    }
    await this.payouts.request(
      collaboration.id,
      payout,
      options.payoutKey ?? settlePayoutKey(collaboration.id),
      now,
      tx,
    );
    await this.refunds.request(
      collaboration.id,
      refund,
      options.refundKey ?? settleRefundKey(collaboration.id),
      tx,
    );
    return { payout, refund };
  }

  // 운영 명령 resume-settlement: 조회수를 읽지 못해 멈춘 협업을 운영자가 준 조회수로 정산한다(호출한 쪽의 트랜잭션 안).
  // 지급과 환급은 일반 정산과 같은 키·같은 줄이다. 졌으면(그사이 다른 길이 정산·변경했다) null이다.
  async settleHaltedWithViews(
    tx: Prisma.TransactionClient,
    collaboration: Collaboration,
    views: number,
  ): Promise<{ payout: number; refund: number } | null> {
    const reward = await rewardOf(collaboration, this.repository, tx);
    return this.commitSettlement(
      tx,
      collaboration,
      'HALTED',
      (escrow) => planByViews(reward, views, escrow),
      settleJobKey(collaboration.id),
      {
        confirmedBy: 'OPERATOR',
        patch: { haltedReason: null, stageBeforeHalt: null },
      },
    );
  }

  // 운영 명령 force-payout: 보관액 안에서 amount를 지급하고 남은 보관액은 사장님에게 돌려준 뒤 정산으로 끝낸다.
  // 수수료는 일반 정산처럼 수익으로 남는다. amount가 보관액보다 크면 던진다(호출한 쪽이 먼저 확인하지만 한 번 더 막는다).
  settleForced(
    tx: Prisma.TransactionClient,
    collaboration: Collaboration,
    amount: number,
  ): Promise<{ payout: number; refund: number } | null> {
    return this.commitSettlement(
      tx,
      collaboration,
      collaboration.stage,
      (escrow) => {
        if (!Number.isInteger(amount) || amount < 0 || amount > escrow) {
          throw new Error(
            `강제 지급액(${amount})이 보관액(${escrow})을 넘거나 올바르지 않아요.`,
          );
        }
        // 운영자가 정한 금액이라 고정 현금과 조회수 수당으로 나누지 않고 전부 수당 칸에 둔다(옛 정산 행 이전과 같다).
        return {
          finalViews: null,
          payout: amount,
          refund: escrow - amount,
          fixedCash: 0,
          viewPay: amount,
        };
      },
      forcePayoutKey(collaboration.id),
      {
        confirmedBy: 'OPERATOR',
        patch: { haltedReason: null, stageBeforeHalt: null },
        payoutKey: forcePayoutKey(collaboration.id),
        refundKey: forcePayoutRefundKey(collaboration.id),
        postings: ({ payout, refund }) => [
          ...postingsForForcedPayout({ amount: payout }),
          ...postingsForForcedRefund({ amount: refund }),
        ],
      },
    );
  }

  // 정산 커밋 뒤의 단계(작업 등록, 알림, PG 환급)를 협업 id로 이어서 한다. 운영 명령이 정산을 커밋한 뒤 부른다.
  finishSettlementOf(
    collaborationId: string,
    keys?: { payout: string; refund: string },
  ): Promise<void> {
    return this.finisher.finishOf(collaborationId, keys);
  }

  // 그날의 줄이 없을 때만 읽어서 저장한다. 읽지 못하면 views = null이다(0이 아니다).
  async ensureSnapshot(
    collaboration: Collaboration,
    dayIndex: number,
    context?: JobRunContext,
  ): Promise<void> {
    const existing = await this.repository.findSnapshot(
      collaboration.id,
      dayIndex,
    );
    if (existing) return;
    // 단위는 조건 사본의 형식이 정한다(블로그는 CLICK). 스냅샷은 정보를 남기는 일이라 사본을 못 읽어도 던지지 않고 조회수로 둔다:
    // 돈을 움직이는 계산은 rewardOf가 따로 읽고, 거기서 읽지 못하면 멈춘다.
    const unit = countUnitOfTerms(collaboration.terms);
    const { views, metrics } = await this.readViewsWithMetrics(
      collaboration,
      unit,
      dayIndex,
      context,
    );
    await this.repository.createSnapshotIfAbsent({
      collaborationId: collaboration.id,
      dayIndex,
      views,
      metrics: await this.snapshotMetricsOf(
        collaboration,
        dayIndex,
        metrics,
        unit,
      ),
      takenAt: this.clock.now(),
    });
  }

  // 보조 지표와 이상치 표시. 정보용이라 만들다 실패해도 스냅샷(조회수)과 정산을 막지 않는다: 삼키고 null로 둔다.
  // 새 길로 읽지 않은 날(metrics가 null)은 열도 null이다. 읽은 값이 있으면 플랫폼과 상관없이 같은 모양으로 저장한다
  // (API 연결 플랫폼은 물론 연결 없이 읽는 쇼츠, 이어서 클릭으로 세는 블로그도 같은 표를 쓴다).
  private async snapshotMetricsOf(
    collaboration: Collaboration,
    dayIndex: number,
    metrics: PostMetrics | null,
    unit: CountUnit,
  ): Promise<Prisma.InputJsonObject | null> {
    if (metrics === null) return null;
    try {
      const platform = postRefOf(collaboration)?.platform;
      if (platform === undefined) return null;
      // 직전 날 줄이 없거나 읽지 못한 날(null)이면 하루 사이 변화는 판정하지 않는다.
      const previous =
        dayIndex > 0
          ? await this.repository.findSnapshot(collaboration.id, dayIndex - 1)
          : null;
      // 인터페이스는 Prisma의 JSON 입력 타입(인덱스 시그니처)에 바로 대입되지 않아 같은 값을 객체로 펼친다.
      return {
        ...buildSnapshotMetrics(platform, metrics, {
          previousViews: previous?.views ?? null,
          unit,
        }),
      };
    } catch (error) {
      this.logger.warn(
        `스냅샷의 보조 지표를 만들지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return null;
    }
  }

  // 조회수를 연속 3일 읽지 못했는가. 날마다의 스냅샷 작업과 마지막 날의 정산 작업이 같은 규칙(unreadable-rule)을 쓴다:
  // 어느 쪽이 먼저 돌아도 결과가 같다. atSettlement이면 줄이 없는 마지막 3일도 읽지 못한 날로 센다.
  private async isUnreadable(
    collaboration: Collaboration,
    atSettlement: boolean,
  ): Promise<boolean> {
    return isViewCountUnreadable(
      await this.repository.listSnapshots(collaboration.id),
      { atSettlement, lastDay: measurementDaysOf(collaboration) },
    );
  }

  // 캡처 기한(측정 기간이 끝난 뒤 3일)에 협업을 멈추는 작업을 올린다. 같은 키라 다시 불러도 한 번만 올라간다.
  private async scheduleEvidenceHalt(
    collaboration: Collaboration,
  ): Promise<void> {
    const endsAt = collaboration.countingEndsAt ?? this.clock.now();
    await this.jobs.schedule(
      'evidence-missing-halt',
      { collaborationId: collaboration.id },
      new Date(endsAt.getTime() + VIEW_REPORT_POLICY.evidenceWaitDays * DAY_MS),
      evidenceHaltJobKey(collaboration.id),
    );
  }

  // evidence-missing-halt 작업의 몸: 기한까지 캡처가 없으면 조회수를 읽지 못해 멈추는 길로 간다. 캡처가 있거나 계산이 있으면 아무 일도 없다.
  // 멈춤 판정과 전이를 협업 행을 잠근 한 트랜잭션에서 한다(오퍼 → 협업): 캡처를 받는 쪽(submitEvidence)이 같은 잠금을 잡으므로,
  // 판정 직후 캡처와 계산이 커밋돼도 그 계산이 있는 협업을 멈추지 않는다(멈추면 확인·재개·강제 끝내기가 모두 막혀 갇힌다).
  // 멈추는 도중에 죽어 다시 돌 때는 남은 정리를 마친다.
  async haltIfEvidenceMissing(collaborationId: string): Promise<void> {
    const collaboration = await this.collaborations.findById(collaborationId);
    if (!collaboration) return;
    if (isViewCountHalt(collaboration)) {
      await this.finishHalt(collaboration);
      return;
    }
    const measuring = measurementStageOf(collaboration.kind);
    if (collaboration.stage !== measuring) return;
    const halted = await this.repository.transaction<boolean, false>(
      async (tx, rollback) => {
        if (!(await this.repository.lockCollaboration(collaborationId, tx))) {
          return rollback(false);
        }
        const fresh = await this.collaborations.findById(collaborationId, tx);
        if (fresh?.stage !== measuring) return rollback(false);
        if (
          (await this.repository.findSettlement(collaborationId, tx)) ||
          (await this.repository.findEvidence(collaborationId, tx))
        ) {
          return rollback(false);
        }
        return this.collaborations.advance(
          collaborationId,
          measuring,
          'HALTED',
          {
            stageBeforeHalt: measuring,
            haltedReason: VIEW_COUNT_HALT_REASON,
          },
          tx,
        );
      },
    );
    if (!halted) return;
    const fresh = await this.collaborations.findById(collaborationId);
    if (fresh && isViewCountHalt(fresh)) await this.finishHalt(fresh);
  }

  // 조회수 집계를 읽지 못해 협업을 멈춘다. 돈은 에스크로에 그대로 있다.
  // 조건부 전이가 이겼을 때만(또는 이미 조회수 사유로 멈춰 있을 때만) 뒷정리와 운영자 알림으로 간다:
  // 전이에서 졌다면(동시 정산 등) 멈춘 것이 아니므로 거짓 경보를 보내지 않는다.
  async halt(collaboration: Collaboration): Promise<void> {
    const measuring = measurementStageOf(collaboration.kind);
    await this.collaborations.advance(collaboration.id, measuring, 'HALTED', {
      stageBeforeHalt: measuring,
      haltedReason: VIEW_COUNT_HALT_REASON,
    });
    const fresh = await this.collaborations.findById(collaboration.id);
    if (fresh && isViewCountHalt(fresh)) await this.finishHalt(fresh);
  }

  // 멈춘 뒤의 정리: 운영자와 양쪽에 알리고, 정산과 남은 조회수 작업은 맨 뒤에 취소한다.
  // 알림이 먼저다: 운영자 알림이나 알림함이 이 작업의 재시도 기간 내내 죽어 있어도 작업이 남아 있어야 다시 돌아 알릴 수 있다
  // (취소가 먼저면 다시 돌 작업이 없어 알림 없이 멈춘 협업만 남는다). 취소는 오류를 삼킨다.
  // 멈추는 도중에 죽어 다시 돌 때도 여기로 오므로, 운영자 알림은 이미 나갔어도 다시 나갈 수 있다(한 번도 안 가는 것보다 낫다).
  // 사용자 알림은 멈춤 한 번마다 키가 하나라(haltedNoticeKey) 다시 돌아도 한 건이고, 풀었다가 다시 멈추면 새로 간다.
  private async finishHalt(collaboration: Collaboration): Promise<void> {
    await this.operatorAlert.alert({
      subject: '조회수를 읽지 못해 협업이 멈췄어요. 확인해 주세요.',
      body: `협업 ID: ${collaboration.id}`,
    });
    const target = { kind: 'COLLABORATION', id: collaboration.id } as const;
    const dedupeKey = haltedNoticeKey(
      collaboration.id,
      collaboration.updatedAt,
    );
    await this.notifications.notify({
      userId: collaboration.commissionerId,
      role: 'STORE',
      kind: 'COLLABORATION_HALTED',
      target,
      dedupeKey,
    });
    await this.notifications.notify({
      userId: collaboration.creatorId,
      role: 'CREATOR',
      kind: 'COLLABORATION_HALTED',
      target,
      dedupeKey,
    });
    await this.jobs.cancel(settleJobKey(collaboration.id));
    await this.jobs.cancel(evidenceHaltJobKey(collaboration.id));
    for (let day = 0; day <= MAX_SNAPSHOT_DAYS; day += 1) {
      await this.jobs.cancel(snapshotJobKey(collaboration.id, day));
    }
  }

  // 조회수와, 새 길(SNS 공식 API·쇼츠·블로그 클릭)로 읽었다면 보조 지표를 함께 돌려준다. 읽지 못하면 views는 null이다(0이 아니다).
  // 블로그(단위 CLICK)는 추적 링크로 센 클릭이 views 자리에 들어간다. platform이 없는 옛 협업은 지금까지의 길(viewCount) 그대로이고 metrics는 null이다.
  private async readViewsWithMetrics(
    collaboration: Collaboration,
    unit: CountUnit,
    dayIndex: number,
    context?: JobRunContext,
  ): Promise<{ views: number | null; metrics: PostMetrics | null }> {
    if (!collaboration.submittedUrl || !collaboration.submittedAt) {
      return { views: null, metrics: null };
    }
    // 블로그 클릭(단위 CLICK)은 외부 읽기가 아니라 우리 DB의 추적 링크 클릭을 센다. 다른 길보다 먼저 가른다:
    // 블로그 크리에이터는 인스타 연결이 없어도 되고 플랫폼 지표 포트로 읽을 값도 없다.
    if (unit === 'CLICK') {
      return this.readBlogClicks(collaboration, dayIndex, context);
    }
    // 길은 열(collaboration.platform)로만 가른다(2단계 설계 Ruling 8). platform이 null인 옛 행은 주소가
    // 틱톡·스레드로 해석돼도 옛 길이다: 제출 때 소유 확인과 연결을 거치지 않은 행이 새 길로 새면 안 된다.
    if (viaSnsMetrics(collaboration.platform)) {
      const outcome = await this.snsMetrics.readViews(collaboration, {
        finalAttempt: context?.finalAttempt ?? false,
      });
      // 던진 SnsReadFailedError는 그대로 올라가 큐가 다시 시도한다. 못 읽은 날은 옛 규칙처럼 null이다.
      return outcome.kind === 'VIEWS'
        ? { views: outcome.views, metrics: outcome.metrics }
        : { views: null, metrics: null };
    }
    // 쇼츠: 크리에이터의 연결이 아니라 영상 id로 공개 통계를 읽는다. 인스타 연결 검사(readViewsLegacy)보다 먼저 가른다:
    // 쇼츠 크리에이터는 인스타 계정이 없어도 되므로 그 검사에 걸리면 날마다 읽지 못한 날로 남는다.
    if (collaboration.platform === 'YOUTUBE') {
      return this.readYoutubeShorts(collaboration, context);
    }
    return {
      views: await this.readViewsLegacy(collaboration, context),
      metrics: null,
    };
  }

  // 블로그 글의 대표 값은 지금까지 센 클릭 수다(같은 기기는 하루 한 번만 센다). 클릭은 우리가 직접 세므로 0도 "읽은 값"이다:
  // 아무도 누르지 않은 날을 null(못 읽음)로 두면 사흘 뒤 크리에이터에게 캡처를 요청하는 거짓 경로가 열린다.
  // DB 오류는 큐가 다시 시도하게 던지고, 마지막 시도면 날이 줄 없이 빠지지 않게 읽지 못한 날로 기록한다(다른 길과 같은 규칙).
  // 센 시각의 끝은 min(지금, 제출 + dayIndex일)이다(작업을 올린 시각과 같은 기준): 큐가 밀리거나 재시도로 늦게 돈 날이
  // 그 뒤의 클릭까지 담아 다음 날보다 커지거나(하루 급증 표시), 순서가 뒤바뀌어 줄어 보이지(감소 표시) 않게 한다.
  // 마지막 날(제출 + 측정 기간)은 집계 창의 끝이라 창 안의 모든 클릭을 센다.
  private async readBlogClicks(
    collaboration: Collaboration,
    dayIndex: number,
    context?: JobRunContext,
  ): Promise<{ views: number | null; metrics: PostMetrics | null }> {
    const now = this.clock.now();
    const submittedAt = collaboration.submittedAt;
    const dayEnd =
      submittedAt === null
        ? now
        : new Date(submittedAt.getTime() + dayIndex * DAY_MS);
    const until = dayEnd < now ? dayEnd : now;
    try {
      const clicks = await this.trackingLinks.cumulativeClicks(
        collaboration.id,
        until,
      );
      return {
        views: clicks,
        metrics: {
          views: clicks,
          viewsMetricName: 'clicks',
          clicks,
          observedAt: now,
        },
      };
    } catch (error) {
      if (context?.finalAttempt) {
        this.logger.error(
          `마지막 시도에서도 클릭 수를 읽지 못해 읽지 못한 날로 기록해요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
        return { views: null, metrics: null };
      }
      throw error;
    }
  }

  // 쇼츠 영상의 공개 통계로 대표 조회수와 보조 지표를 만든다. 읽지 못하면 views는 null이다(0이 아니다).
  // - 영상이 없거나 비공개·삭제: 다시 읽어도 같으므로 재시도 없이 그날을 null로 둔다. 사흘 연속이면 기존 규칙이 캡처를 요청한다.
  // - 할당량·네트워크: 큐가 다시 시도하게 던진다. 마지막 시도면 날이 줄 없이 빠지지 않게 null로 기록한다.
  private async readYoutubeShorts(
    collaboration: Collaboration,
    context?: JobRunContext,
  ): Promise<{ views: number | null; metrics: PostMetrics | null }> {
    const unread = { views: null, metrics: null };
    // postKey는 제출 때 저장한 영상 id다. 없으면 읽을 대상이 없다.
    if (!collaboration.postKey) {
      this.logger.warn('쇼츠 영상 id가 없어 조회수를 읽지 못했어요.');
      return unread;
    }
    try {
      const stats = await this.youtube.readVideo(collaboration.postKey);
      // 음수나 소수는 잘못 읽은 값이다. 그 값으로 돈을 움직이지 않는다.
      if (!Number.isInteger(stats.views) || stats.views < 0) return unread;
      return {
        views: stats.views,
        metrics: {
          views: stats.views,
          viewsMetricName: 'viewCount',
          // 올린 사람이 숨긴 값(null)은 키를 빼 "있었는데 없는" 값처럼 보이지 않게 한다.
          ...(stats.likes === null ? {} : { likes: stats.likes }),
          ...(stats.comments === null ? {} : { comments: stats.comments }),
          observedAt: this.clock.now(),
        },
      };
    } catch (error) {
      if (error instanceof YoutubeVideoNotFoundError) return unread;
      if (
        error instanceof YoutubeQuotaError ||
        error instanceof ExternalServiceError
      ) {
        if (context?.finalAttempt) {
          this.logger.error(
            `마지막 시도에서도 쇼츠 조회수를 읽지 못해 읽지 못한 날로 기록해요: ${error.name}`,
          );
          return unread;
        }
        throw error;
      }
      // 예상 밖의 오류도 큐가 다시 시도하게 던진다. 마지막 시도면 읽지 못한 날로 기록한다(옛 길과 같은 규칙).
      if (context?.finalAttempt) {
        this.logger.error(
          `마지막 시도에서도 쇼츠 조회수를 읽지 못해 읽지 못한 날로 기록해요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
        return unread;
      }
      throw error;
    }
  }

  // 연결된 인스타그램 계정이 없으면 읽을 수 없다(수락 조건과 해제 제한이 있어 보통은 있다). 0회가 아니라 읽기 실패다.
  private async readViewsLegacy(
    collaboration: Collaboration,
    context?: JobRunContext,
  ): Promise<number | null> {
    if (!collaboration.submittedUrl || !collaboration.submittedAt) return null;
    if (!(await this.instagram.getConnection(collaboration.creatorId))) {
      this.logger.warn('연결된 인스타그램 계정이 없어 조회수를 읽지 못했어요.');
      return null;
    }
    try {
      const views = await this.viewCount.read({
        url: collaboration.submittedUrl,
        submittedAt: collaboration.submittedAt,
      });
      // 음수나 소수는 잘못 읽은 값이다. 그 값으로 돈을 움직이지 않는다.
      return Number.isInteger(views) && views >= 0 ? views : null;
    } catch (error) {
      if (error instanceof ViewCountUnavailableError) return null;
      // 예상 밖의 오류는 던져 큐가 다시 시도하게 한다. 마지막 시도라면 더 던져도 날이 비므로 읽지 못한 날로 기록한다.
      if (context?.finalAttempt) {
        this.logger.error(
          `마지막 시도에서도 조회수를 읽지 못해 읽지 못한 날로 기록해요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
        return null;
      }
      throw error;
    }
  }
}

export function isViewCountHalt(collaboration: Collaboration): boolean {
  return (
    collaboration.stage === 'HALTED' &&
    collaboration.haltedReason === VIEW_COUNT_HALT_REASON
  );
}

// 조건 사본(고정 현금, 조회수 단가, 상한)으로 지급·환급을 정한다. 상한은 에스크로 잔액이 아니라 조건의 값이다.
// 조회수 수당이 없는 협업은 조회수로 정산하지 않는다(planFixed).
function planByViews(
  reward: SettlementReward,
  views: number,
  escrow: number,
): {
  finalViews: number;
  payout: number;
  refund: number;
  fixedCash: number;
  viewPay: number;
} {
  if (reward.viewRatePerThousand === null || reward.perViewCap === null) {
    throw new Error('조회수 수당이 없는 협업은 조회수로 정산할 수 없어요.');
  }
  assertEscrowMatches(reward, escrow);
  const { viewPay, payout, refund } = settleReward({
    views,
    ratePerThousand: reward.viewRatePerThousand,
    cap: reward.perViewCap,
    fixedCash: reward.fixedCash,
    unit: reward.unit,
  });
  return {
    finalViews: views,
    payout,
    refund,
    fixedCash: reward.fixedCash,
    viewPay,
  };
}

// 고정 현금만 있는 협업의 정산: 조회수 없이(finalViews = null) 고정 현금 전부를 지급하고 환급은 없다.
function planFixed(
  reward: SettlementReward,
  escrow: number,
): {
  finalViews: null;
  payout: number;
  refund: number;
  fixedCash: number;
  viewPay: number;
} {
  assertEscrowMatches(reward, escrow);
  const { viewPay, payout, refund } = settleReward({
    views: 0,
    ratePerThousand: 0,
    cap: 0,
    fixedCash: reward.fixedCash,
    unit: reward.unit,
  });
  return {
    finalViews: null,
    payout,
    refund,
    fixedCash: reward.fixedCash,
    viewPay,
  };
}

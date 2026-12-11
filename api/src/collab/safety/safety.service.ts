import { Injectable, Logger } from '@nestjs/common';
import {
  Collaboration,
  Prisma,
  Report,
  ReportReason,
  ReportTargetKind,
  UserRole,
} from '@prisma/client';
import { isMoneyHeld } from '../collaborations/collaboration-stage';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { ConversationDetailModel } from '../conversations/dto/conversation.model';
import { ConversationsService } from '../conversations/conversations.service';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { OffersService } from '../offers/offers.service';
import { haltedNoticeKey, haltJobKeys } from '../../money/settlements/job-keys';
import { SettlementsRepository } from '../../money/settlements/settlements.repository';
import { CreateFeaturedPostReportDto } from './dto/create-featured-post-report.dto';
import { CreateReportDto, REPORT_DETAIL_MAX } from './dto/create-report.dto';
import { FeaturedPostReportCreatedModel } from './dto/featured-post-report-created.model';
import { ReportCreatedModel } from './dto/report-created.model';
import { SafetyRepository } from './safety.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 신고로 멈춘 협업의 사유(collaborations.haltedReason). 운영 명령 resume이 이 값으로 되돌린다.
export const REPORTED_HALT_REASON = 'REPORTED';

const MONEY_HELD_MESSAGE = '진행 중인 협업이 있어요. 문의하기로 알려 주세요.';
const ALREADY_REPORTED_MESSAGE = '이미 신고했어요.';
const CONTENT_ALREADY_REPORTED_MESSAGE = '이미 신고한 콘텐츠예요.';

// 서로 다른 신고자가 이만큼 열린 신고를 하면 대표 게시물을 숨긴다(2026-12-04 개정).
export const FEATURED_POST_HIDE_THRESHOLD = 3;
const FEATURED_POST_NOTE_MAX = 200;

const REASON_LABEL: Record<ReportReason, string> = {
  SPAM: '광고·스팸',
  ABUSE: '부적절한 말',
  FRAUD: '사기 의심',
  OTHER: '기타',
  COPYRIGHT: '다른 사람의 콘텐츠',
  INAPPROPRIATE_CONTENT: '부적절한 콘텐츠',
};

const notFound = (): AppError =>
  new AppError('NOT_FOUND', '대상을 찾을 수 없어요.');

// 신고를 저장하는 트랜잭션이 돌려주는 결과. 멈춘 협업과 멈추지 않은 이유를 커밋 뒤의 알림·메일이 쓴다.
interface ReportOutcome {
  report: Report;
  halted: Collaboration[];
  // 조회 자료 확인 전의 정산이 있어 멈추지 못한 협업. 돈은 확인 전에는 나가지 않는다.
  unhalted: Collaboration[];
}

// 차단과 신고. 둘 다 상대에게 사실을 알리지 않는다(알림·안내 줄 없음). 신고로 돈이 보관 중인 협업이 멈출 때만 양쪽에
// "협업이 잠시 멈췄어요"가 가고, 누가 신고했는지는 어디에도 담지 않는다.
@Injectable()
export class SafetyService {
  private readonly logger = new Logger(SafetyService.name);

  constructor(
    private readonly repository: SafetyRepository,
    private readonly conversations: ConversationsService,
    private readonly collaborations: CollaborationsRepository,
    private readonly offers: OffersService,
    private readonly settlements: SettlementsRepository,
    private readonly notifications: NotificationsService,
    private readonly jobs: JobScheduler,
    private readonly operatorAlert: OperatorAlertPort,
    private readonly clock: Clock,
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly featuredPosts: FeaturedPostsService,
    private readonly visibility: VisibilityService,
  ) {}

  // 상대를 차단한다. 두 사람 사이의 협업 가운데 돈이 보관 중인 것이나 결제가 진행 중인 것이 하나라도 있으면 409다.
  // 통과하면 한 트랜잭션에서: 차단 행, 열린 제안(SENT)을 사유 BLOCKED로 끝내고 그 방 닫기, 결제 전 가게 협업 취소,
  // 두 사람 사이의 모든 방 닫기(오퍼 방 포함, 참가자로 찾는다).
  // 협업 방에는 안내 줄도 알림도 남기지 않는다: 상대는 닫힌 방(`대화가 종료됐어요.`)만 본다. 차단으로 끝난 제안은 상대에게
  // 여느 종료와 같은 "제안이 종료됐어요." 줄과 알림만 남긴다(설계 5.3, R14) — 차단 사실은 어디에도 담지 않는다.
  // 잠금 순서는 두 사람 쌍 → 정산 → 오퍼 → 협업 → 방이다(쌍 잠금 다음 lockAndListBetween이 정산·오퍼·협업을 먼저 잠근다).
  // 결제·장부 행은 건드리지 않는다.
  async block(
    userId: string,
    conversationId: string,
  ): Promise<ConversationDetailModel> {
    const room = await this.requireRoom(userId, conversationId);
    const counterpartId = room.counterpartId;
    const now = this.clock.now();
    const closed = await this.repository.transaction(async (tx) => {
      // 쌍 잠금이 먼저다: 이 쌍의 오퍼 보내기·가게 페이지 제안·거절 되돌리기와 한 줄로 선다(blockPairLockKey).
      await this.repository.lockPair(userId, counterpartId, tx);
      const collaborations = await this.collaborations.lockAndListBetween(
        userId,
        counterpartId,
        tx,
      );
      if (collaborations.some((c) => isMoneyHeld(c.kind, c.stage))) {
        throw new AppError('CONFLICT', MONEY_HELD_MESSAGE);
      }
      // 결제가 진행 중(60분 안의 대기 결제)이면 돈이 곧 들어올 수 있어 돈이 보관 중일 때와 같이 막는다.
      // 막지 않으면 협업을 끝낸 뒤 승인이 와서 운영자가 수동으로 환급하게 되고, 그 사이 결제창은 열려 있다. 60분이 지나면 풀린다.
      for (const c of collaborations) {
        if (await this.collaborations.hasOpenPayment(c.id, now, tx)) {
          throw new AppError('CONFLICT', MONEY_HELD_MESSAGE);
        }
      }
      await this.repository.saveBlock(userId, counterpartId, now, tx);
      // 열린 오퍼(차단으로 끝내고 그 방을 닫음)와 결제 전 가게 협업.
      const afterOffers = await this.offers.endForBlock(
        userId,
        counterpartId,
        tx,
      );
      return {
        closedRoomIds: await this.conversations.closeBetween(
          userId,
          counterpartId,
          tx,
        ),
        afterOffers,
      };
    });
    // 닫힌 방을 양쪽 화면이 다시 읽게 한다(상대는 `대화가 종료됐어요.`만 본다). 전달 실패는 차단에 영향이 없다.
    for (const id of closed.closedRoomIds) {
      await this.conversations.publishUpdated(id, 'STATUS');
    }
    // 차단으로 끝난 제안의 방 줄과 상대의 "제안이 종료됐어요" 알림(여느 종료와 같은 모습).
    await closed.afterOffers();
    return this.conversations.get(userId, conversationId);
  }

  // 신고를 저장하고 운영자에게 메일을 보낸다. 대상은 내가 참가한 방이나 그 상대여야 한다(아니면 404).
  // 돈이 보관 중인 협업(대화방 신고는 그 방의 협업, 사용자 신고는 둘 사이의 모든 협업, 협업 없는 오퍼 방 신고는 없음)이면
  // 그 협업을 HALTED(REPORTED)로 멈춘다:
  // 보관 중인 금액은 운영자가 확인할 때까지 지급되지 않는다(2026-11-11 소유자 결정).
  async report(
    userId: string,
    input: CreateReportDto,
  ): Promise<ReportCreatedModel> {
    const detail = this.cleanDetail(input.detail);
    const target = await this.resolveTarget(userId, input);
    if (
      await this.repository.findReport(userId, input.targetKind, input.targetId)
    ) {
      throw new AppError('CONFLICT', ALREADY_REPORTED_MESSAGE);
    }
    const now = this.clock.now();
    const outcome = await this.repository.transaction(
      async (tx): Promise<ReportOutcome> => {
        const collaborations = await this.collaborations.lockAndListBetween(
          userId,
          target.counterpartId,
          tx,
        );
        const report = await this.repository.createReport(
          {
            reporterId: userId,
            targetKind: input.targetKind,
            targetId: input.targetId,
            reason: input.reason,
            detail,
            now,
          },
          tx,
        );
        if (!report) throw new AppError('CONFLICT', ALREADY_REPORTED_MESSAGE);
        const halted: Collaboration[] = [];
        const unhalted: Collaboration[] = [];
        for (const c of collaborations) {
          // 협업 없는 오퍼 방이면 collaborationId가 null이라 어떤 협업과도 같지 않다.
          if (target.halts !== 'ALL' && c.id !== target.halts.collaborationId)
            continue;
          // 이미 멈춘 협업은 다시 멈출 것이 없다(돈은 그대로 보관 중이다).
          if (c.stage === 'HALTED' || !isMoneyHeld(c.kind, c.stage)) continue;
          // 조회 자료 확인 전의 정산이 있으면 멈추지 않는다: 멈추면 확인·재개·강제 끝내기가 모두 막힌다(운영 명령 halt와 같다).
          // 돈은 확인 전에는 나가지 않으므로 운영자 메일로 알린다.
          const settlement = await this.settlements.findSettlement(c.id, tx);
          if (settlement && settlement.status !== 'CONFIRMED') {
            unhalted.push(c);
            continue;
          }
          const moved = await this.collaborations.advance(
            c.id,
            c.stage,
            'HALTED',
            { stageBeforeHalt: c.stage, haltedReason: REPORTED_HALT_REASON },
            tx,
          );
          if (!moved) {
            unhalted.push(c);
            continue;
          }
          // 멈춘 뒤의 행(멈춘 시각 updatedAt이 알림 키에 쓰인다). 돈과 관련된 상태 변경이라 감사 기록도 같은 트랜잭션에서 남긴다.
          const fresh = await this.collaborations.findById(c.id, tx);
          if (!fresh) throw new AppError('CONFLICT', '협업을 찾을 수 없어요.');
          await this.repository.writeHaltAudit(
            {
              collaborationId: c.id,
              reportId: report.id,
              from: c.stage,
              now,
            },
            tx,
          );
          halted.push(fresh);
        }
        return { report, halted, unhalted };
      },
    );
    await this.afterReport(userId, input, outcome);
    return { id: outcome.report.id };
  }

  // 광고주가 대표 게시물을 신고한다. 한 사람이 한 게시물에 한 번(유일 제약), 서로 다른 세 명의 열린 신고가 쌓이면 숨긴다.
  // 지워졌거나 이미 숨겨졌거나 올린 크리에이터가 이 광고주에게 보이지 않으면(차단·피하는 업종) 없는 것과 같게 404다.
  // 신고 행과 숨김은 한 트랜잭션이다: 게시물 행을 먼저 잠가 같은 게시물의 신고가 한 줄로 서고, 숨김은 조건부 갱신이라
  // 세 번째 이후 신고가 겹쳐도 숨김과 숨김 알림은 한 번뿐이다. 알림은 커밋 뒤에 보낸다.
  async reportFeaturedPost(
    userId: string,
    postId: string,
    input: CreateFeaturedPostReportDto,
  ): Promise<FeaturedPostReportCreatedModel> {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '광고주 계정만 쓸 수 있어요.');
    }
    const store = await this.stores.requireMyStore(userId);
    const note = this.cleanNote(input.note);
    if (!UUID.test(postId)) throw notFound();
    const post = await this.featuredPosts.findReportable(postId);
    if (
      !post ||
      !(await this.visibility.creatorVisibleTo(post.creatorId, {
        userId,
        kind: 'STORE',
        industry: store.industry,
      }))
    ) {
      throw notFound();
    }
    if (await this.repository.findReport(userId, 'FEATURED_POST', postId)) {
      throw new AppError('CONFLICT', CONTENT_ALREADY_REPORTED_MESSAGE);
    }
    const now = this.clock.now();
    const outcome = await this.repository.transaction(async (tx) => {
      // 그 사이 지워졌으면 없는 것과 같다. 그 사이 다른 신고로 숨겨졌더라도 이 신고는 저장한다(막 누른 사람에게 오류를 주지 않는다).
      if (!(await this.featuredPosts.lockForReport(postId, tx))) {
        throw notFound();
      }
      const report = await this.repository.createReport(
        {
          reporterId: userId,
          targetKind: 'FEATURED_POST',
          targetId: postId,
          reason: input.reason,
          detail: note,
          now,
        },
        tx,
      );
      if (!report) {
        throw new AppError('CONFLICT', CONTENT_ALREADY_REPORTED_MESSAGE);
      }
      const openReports = await this.repository.countOpenForTarget(
        'FEATURED_POST',
        postId,
        tx,
      );
      const hidden =
        openReports >= FEATURED_POST_HIDE_THRESHOLD &&
        (await this.featuredPosts.hideForReports(postId, now, tx));
      return { reportId: report.id, openReports, hidden };
    });
    this.alertFeaturedPostReport(postId, input.reason, outcome);
    return { reportId: outcome.reportId };
  }

  // 운영 명령 resolve-report: 처리 완료로 표시한다. 감사 기록과 같은 트랜잭션이라 tx를 받는다.
  resolveReport(id: string, operator: string, tx: Prisma.TransactionClient) {
    return this.repository.resolveReport(id, operator, this.clock.now(), tx);
  }

  // 운영 명령 suspend-reported-user: 신고 한 건(대상 종류와 id)을 읽는다. 없으면 null.
  async findReportTarget(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ targetKind: ReportTargetKind; targetId: string } | null> {
    const report = await this.repository.findReportById(id, tx);
    return report
      ? { targetKind: report.targetKind, targetId: report.targetId }
      : null;
  }

  // 운영 명령 unhide-content·delete-content·resolve-content-reports: 대표 게시물의 열린 신고를 모두 처리 완료로 표시하고 그 수를 돌려준다.
  resolveFeaturedPostReports(
    postId: string,
    operator: string,
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    return this.repository.resolveOpenForTarget(
      'FEATURED_POST',
      postId,
      operator,
      this.clock.now(),
      tx,
    );
  }

  // 대표 게시물 신고가 커밋된 뒤의 운영자 알림. 언제나 접수 알림, 이 신고로 숨겼으면 숨김 알림을 한 번 더 보낸다.
  // 신고 글(note)은 알림에 넣지 않는다. 알림이 실패해도 저장된 신고는 되돌리지 않는다.
  private alertFeaturedPostReport(
    postId: string,
    reason: ReportReason,
    outcome: { openReports: number; hidden: boolean },
  ): void {
    const tag = postId.slice(0, 8);
    const body = [
      `대상: FEATURED_POST ${postId}`,
      `사유: ${REASON_LABEL[reason]}`,
      `열린 신고 수: ${outcome.openReports}`,
      outcome.hidden
        ? '서로 다른 세 명이 신고해서 이 게시물을 숨겼어요(본인에게만 "확인 중"으로 보여요).'
        : '',
      '운영 명령 예시(--operator, --reason은 필수):',
      `  yarn ops unhide-content --post ${postId} --operator <이름> --reason <사유>`,
      `  yarn ops delete-content --post ${postId} --operator <이름> --reason <사유>`,
      `  yarn ops resolve-content-reports --post ${postId} --operator <이름> --reason <사유>`,
    ]
      .filter((line) => line !== '')
      .join('\n');
    this.sendAlert(`[Cora] 신고 접수 · 대표 게시물 ${tag}`, body);
    if (outcome.hidden) {
      this.sendAlert(`[Cora] 대표 게시물 숨김 · ${tag}`, body);
    }
  }

  // 운영자 알림은 기다리지 않는다(느려도 신고 응답이 늦어지지 않게). 부르는 것은 이 요청 안에서 시작되고 실패는 로그로만 남긴다.
  private sendAlert(subject: string, body: string): void {
    void (async () => {
      try {
        await this.operatorAlert.alert({ subject, body });
      } catch (error) {
        this.logger.error(
          `운영자 알림을 보내지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    })();
  }

  // 신고가 커밋된 뒤의 일: 멈춘 협업의 작업 취소, 양쪽 알림과 화면 갱신, 운영자 메일.
  // 모두 이미 저장된 신고와 멈춤을 되돌리지 않으므로 실패해도 던지지 않고(신고자가 다시 눌러도 409가 된다) 작업 취소 실패는 메일에 적는다.
  private async afterReport(
    reporterId: string,
    input: CreateReportDto,
    outcome: ReportOutcome,
  ): Promise<void> {
    const failures: string[] = [];
    for (const c of outcome.halted) {
      if (!(await this.cancelJobs(c.id)))
        failures.push(`작업 취소 실패: ${c.id}`);
      await this.notifyHalted(c);
      const roomId = await this.conversations.idForCollaboration(c.id);
      if (roomId) await this.conversations.publishUpdated(roomId, 'STATUS');
    }
    const halted = outcome.halted.length > 0;
    const body = [
      `신고 ID: ${outcome.report.id}`,
      `대상: ${input.targetKind} ${input.targetId}`,
      `신고자 ID: ${reporterId}`,
      `설명: ${outcome.report.detail ?? '(없음)'}`,
      ...outcome.halted.map(
        (c) => `멈춘 협업: ${c.id} (${c.stageBeforeHalt ?? '?'} → HALTED)`,
      ),
      ...outcome.unhalted.map(
        (c) =>
          `멈추지 못한 협업: ${c.id} (${c.stage}, 조회 자료 확인 전 정산이 있어요. 돈은 확인 전에는 나가지 않아요)`,
      ),
      ...failures,
    ].join('\n');
    // 운영자 메일은 기다리지 않는다: 메일 서버가 느려도 신고 응답이 늦어지지 않게, 부르기만 하고 실패는 로그로 남긴다
    // (신고와 멈춤은 이미 저장됐다). 메일을 보내는 호출 자체는 이 요청 안에서 시작된다.
    void (async () => {
      try {
        await this.operatorAlert.alert({
          subject: `[Cora] 신고 접수 · ${REASON_LABEL[input.reason]}${halted ? ' · 협업 멈춤' : ''}`,
          body,
        });
      } catch (error) {
        this.logger.error(
          `운영자 알림을 보내지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    })();
  }

  // 멈춘 협업에 남은 작업을 지운다. 지우지 못해도 처리기가 단계를 다시 보고 건너뛰므로 협업은 멈춘 채다.
  private async cancelJobs(collaborationId: string): Promise<boolean> {
    try {
      for (const key of haltJobKeys(collaborationId)) {
        await this.jobs.cancel(key);
      }
      return true;
    } catch (error) {
      this.logger.error(
        `멈춘 협업의 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return false;
    }
  }

  // 양쪽에 같은 알림을 보낸다. 누가 신고했는지는 담지 않는다(행위자 없음).
  private async notifyHalted(c: Collaboration): Promise<void> {
    const target = { kind: 'COLLABORATION', id: c.id } as const;
    // 멈춤 한 번마다 다른 키: 풀었다가 다시 멈춰도(조회수 실패 멈춤 포함) 알림이 이전 멈춤에 가려 사라지지 않는다.
    const dedupeKey = haltedNoticeKey(c.id, c.updatedAt);
    const sides: { userId: string; role: UserRole }[] = [
      {
        userId: c.commissionerId,
        role: 'STORE',
      },
      { userId: c.creatorId, role: 'CREATOR' },
    ];
    for (const side of sides) {
      try {
        await this.notifications.notify({
          ...side,
          kind: 'COLLABORATION_HALTED',
          target,
          dedupeKey,
        });
      } catch (error) {
        this.logger.warn(
          `협업 멈춤 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
  }

  // 신고 대상이 내 방(또는 그 상대)인지 확인하고 상대와 멈출 수 있는 협업을 정한다. 아니면 404다.
  // 사용자 신고는 둘 사이의 모든 협업(ALL), 협업 방 신고는 그 방의 협업 하나다. 제안 단계의 오퍼 방(협업 없음, null)은 돈이 없으므로
  // 아무것도 멈추지 않는다(설계 5.3): 저장과 운영자 메일만 한다. 둘 사이의 다른 협업까지 멈추면 안 된다.
  private async resolveTarget(
    userId: string,
    input: CreateReportDto,
  ): Promise<{
    counterpartId: string;
    halts: 'ALL' | { collaborationId: string | null };
  }> {
    if (!UUID.test(input.targetId)) throw notFound();
    if (input.targetKind === 'CONVERSATION') {
      const room = await this.requireRoom(userId, input.targetId);
      return {
        counterpartId: room.counterpartId,
        halts: { collaborationId: room.collaborationId },
      };
    }
    if (!(await this.conversations.isRoomPartner(userId, input.targetId))) {
      throw notFound();
    }
    return { counterpartId: input.targetId, halts: 'ALL' };
  }

  private async requireRoom(userId: string, id: string) {
    if (!UUID.test(id)) throw notFound();
    return this.conversations.participantView(userId, id);
  }

  private cleanNote(note: string | undefined): string | null {
    const trimmed = note?.trim() ?? '';
    if (trimmed === '') return null;
    if (Array.from(trimmed).length > FEATURED_POST_NOTE_MAX) {
      throw new AppError('VALIDATION_FAILED', '200자까지 적을 수 있어요.');
    }
    return trimmed;
  }

  private cleanDetail(detail: string | undefined): string | null {
    const trimmed = detail?.trim() ?? '';
    if (trimmed === '') return null;
    if (Array.from(trimmed).length > REPORT_DETAIL_MAX) {
      throw new AppError('VALIDATION_FAILED', '500자까지 적을 수 있어요.');
    }
    return trimmed;
  }
}

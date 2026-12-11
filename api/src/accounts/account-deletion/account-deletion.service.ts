import { Injectable, Logger } from '@nestjs/common';
import { AccountDeletion, Prisma } from '@prisma/client';
import { DeletedUserGate } from '../../core/auth/deleted-user.gate';
import { SuspendedUserGate } from '../../core/auth/suspended-user.gate';
import {
  DeletionBlockedError,
  DeletionBlocker,
  DeletionBlockerFinding,
} from '../../core/account-deletion/account-deletion.participant';
import { DeletionParticipantRegistry } from '../../core/account-deletion/deletion-participant.registry';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import { AuthAdminPort } from '../../core/integrations/auth-admin/auth-admin.port';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { JobRunContext, JobScheduler } from '../../core/jobs/job-scheduler';
import { RealtimePublisher } from '../../core/realtime/realtime-publisher';
import { AccountDeletionRepository } from './account-deletion.repository';
import { accountDeletionJobKey } from './job-keys';

// 막는 사유가 둘 이상이면 이 순서로 첫 문구를 보인다(돈이 보관 중인 협업이 먼저다).
const BLOCKER_ORDER: DeletionBlocker[] = ['MONEY_HELD', 'PAYOUT_PENDING'];

const FALLBACK_MESSAGE = '지금은 탈퇴할 수 없어요. 잠시 뒤 다시 시도해 주세요.';

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly repository: AccountDeletionRepository,
    private readonly participants: DeletionParticipantRegistry,
    private readonly authAdmin: AuthAdminPort,
    private readonly jobs: JobScheduler,
    private readonly operatorAlert: OperatorAlertPort,
    private readonly deletedUsers: DeletedUserGate,
    private readonly realtime: RealtimePublisher,
    private readonly clock: Clock,
    private readonly suspendedUsers: SuspendedUserGate,
  ) {}

  // 탈퇴를 요청한다. 막는 사유가 있으면 409(문구는 참여자가 만든다). 없으면 한 트랜잭션에서 탈퇴 시각과 진행 기록을 남기고,
  // 커밋 뒤에 이 프로세스의 로그인 거절을 바로 켜고, 소켓을 끊고, 정리 작업을 올린다.
  // 막는 사유는 모듈마다 자기 저장소로 읽어 한 트랜잭션에 담을 수 없다. 대신 접수를 커밋한 직후 한 번 더 읽고, 그 사이에
  // 상대가 수락·결제해 사유가 생겼으면 접수를 되돌리고 409로 답한다(작업은 그 뒤에 올리므로 정리는 시작되지 않았다).
  // 이 재확인 뒤에 생기는 사유는 작업 시작·정리 중·인증 계정 삭제 전의 확인이 받는다.
  // 이미 요청한 사용자가 다시 불러도(토큰이 거절되기 전의 틈) 새로 만들지 않고 작업만 다시 올린다.
  // 로그인 거절 기억(DeletedUserGate)은 짧게만 남아, 되돌려진 접수가 다른 프로세스에서 사용자를 계속 잠그지 않는다.
  async request(userId: string): Promise<{ status: 'REQUESTED' }> {
    const findings = await this.collectBlockers(userId);
    if (findings.length > 0) this.refuse(userId, findings);
    const { row } = await this.repository.request(userId, this.clock.now());
    // 새로 접수했든 같은 사용자의 다른 요청이 이미 접수해 두었든, 작업이 시작되기 전이면 이 접수는 아직 되돌려질 수 있다
    // (먼저 접수한 요청이 재확인 중일 수 있다). 되돌려질 수 있는 접수는 이 요청도 직접 재확인한 뒤에야 로그인 거절을 켜고
    // 작업을 올린다. 그렇지 않으면 먼저 접수한 요청이 되돌린 뒤에도 이 요청이 사용자를 탈퇴한 것으로 만들어 둔다.
    if (row.status === 'REQUESTED' && row.attempts === 0) {
      const late = await this.collectBlockers(userId);
      if (late.length > 0) {
        const undone = await this.undoRequest(userId);
        if (undone) this.refuse(userId, late);
        // 되돌리지 못했다면(작업이 이미 시작됐다) 그대로 접수된 것으로 두고 작업이 처리한다.
      }
    }
    this.deletedUsers.markDeleted(userId);
    // 이용이 정지된 사용자의 탈퇴는 열려 있다(탈퇴권). 다만 탈퇴로 정지를 벗어나는 길이라 운영자가 알아볼 수 있게 표시를 남긴다.
    // 확인이 실패해도 탈퇴 접수는 이미 커밋됐으므로 표시만 빼고 이어 간다.
    const suspended = await this.suspendedUsers
      .isSuspended(userId)
      .catch(() => false);
    securityLog('ACCOUNT_DELETION_REQUESTED', {
      userId,
      result: 'ALLOWED',
      reason: suspended ? `${row.status}:WHILE_SUSPENDED` : row.status,
    });
    try {
      await this.realtime.disconnectUsers([userId]);
    } catch (error) {
      // 소켓은 재연결 때 인증에서 어차피 거절된다. 끊지 못해도 탈퇴는 이미 접수됐다.
      this.logger.warn(
        `탈퇴한 사용자의 소켓을 끊지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    await this.schedule(userId, 'REQUEST');
    return { status: 'REQUESTED' };
  }

  private refuse(userId: string, findings: DeletionBlockerFinding[]): never {
    securityLog('ACCOUNT_DELETION_REQUESTED', {
      userId,
      result: 'DENIED',
      reason: findings.map((f) => f.blocker).join('+'),
    });
    throw new AppError('CONFLICT', this.messageOf(findings), {
      blockers: findings.map((f) => f.blocker),
    });
  }

  // 접수를 되돌린다. 되돌리다 실패하면 사용자는 탈퇴한 상태로 남으므로 운영자에게 알린다(작업 시작의 확인이 BLOCKED로 받는다).
  private async undoRequest(userId: string): Promise<boolean> {
    try {
      const undone = await this.repository.cancelRequest(userId);
      if (undone) this.deletedUsers.unmarkDeleted(userId);
      return undone;
    } catch (error) {
      this.logger.error(
        `탈퇴 접수를 되돌리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      await this.alert(
        '[Cora] 탈퇴 접수를 되돌리지 못했어요',
        [
          `사용자: ${userId}`,
          '접수 직후에 보관 금액이 생겼지만 접수를 되돌리지 못했어요. 협업과 돈을 확인한 뒤:',
          `  yarn ops resume-deletion --user ${userId} --operator <이름> --reason <사유>`,
        ].join('\n'),
      );
      return false;
    }
  }

  // 정리 작업(account-deletion). 다시 돌아도 같은 결과여야 한다: 상태에 따라 이어서 한다.
  // 실패는 던져서 큐가 늘어나는 간격으로 다시 시도하게 하고(최대 5번), 마지막 시도에서 실패하면 운영자에게 알린다.
  // 멈춤(BLOCKED)은 던지지 않는다: 다시 해도 같은 결과라서 재시도가 소용없고, 운영자가 확인한 뒤 resume-deletion으로 푼다.
  async run(userId: string, context?: JobRunContext): Promise<void> {
    const row = await this.repository.findByUserId(userId);
    if (!row || row.status === 'DONE' || row.status === 'BLOCKED') return;
    const finalAttempt = context?.finalAttempt ?? true;
    await this.repository.markStarted(userId, this.clock.now());
    let stage: string = row.status === 'REQUESTED' ? 'CLEANUP' : 'AUTH_DELETE';
    try {
      if (row.status === 'REQUESTED') {
        // 요청한 뒤 상대가 오퍼를 수락·결제했거나 정산이 확정됐을 수 있어 정리 전에 다시 본다.
        if (await this.blockedNow(userId)) return;
        for (const participant of this.participants.list()) {
          stage = `CLEANUP:${participant.name}`;
          await participant.cleanup(userId);
        }
        // 정리하는 사이에도 상대가 결제할 수 있다. 되돌릴 수 없는 인증 계정 삭제 전에 한 번 더 본다.
        stage = 'RECHECK';
        if (await this.blockedNow(userId)) return;
        await this.repository.setStatus(
          userId,
          'CLEANED',
          this.clock.now(),
          {},
        );
      } else {
        // CLEANED에서 이어 받는 재시도도 인증 계정을 지우기 전에 다시 본다(그 사이 생겼을 수 있다).
        stage = 'RECHECK';
        if (await this.blockedNow(userId)) return;
      }
      stage = 'AUTH_DELETE';
      await this.authAdmin.deleteUser(userId);
      const now = this.clock.now();
      await this.repository.setStatus(userId, 'DONE', now, {
        doneAt: now,
      });
      securityLog('ACCOUNT_DELETION_RESULT', {
        userId,
        result: 'ALLOWED',
        reason: 'DONE',
      });
    } catch (error) {
      // 정리 도중 참여자가 막는 사유를 만났다(돈이 보관 중인 협업). 다시 해도 같으니 던지지 않고 멈춘다.
      if (error instanceof DeletionBlockedError) {
        await this.block(userId, error.findings);
        return;
      }
      // 오류 메시지는 개인정보를 담을 수 있어 단계 이름만 남긴다.
      const code = `FAILED:${stage}`.slice(0, 100);
      await this.repository
        .recordFailure(userId, code, this.clock.now())
        .catch(() => undefined);
      securityLog('ACCOUNT_DELETION_RESULT', {
        userId,
        result: 'FAILED',
        reason: code,
      });
      if (finalAttempt) {
        await this.alert(
          '[Cora] 회원 탈퇴 정리가 재시도를 다 쓰고 실패했어요',
          [
            `사용자: ${userId}`,
            `단계: ${stage}`,
            `오류: ${error instanceof Error ? error.name : 'unknown'}`,
            '원인을 고친 뒤 다시 돌리세요:',
            `  yarn ops resume-deletion --user ${userId} --operator <이름> --reason <사유>`,
          ].join('\n'),
        );
      }
      throw error;
    }
  }

  // 운영 명령 resume-deletion이 쓴다.
  findStatus(userId: string): Promise<AccountDeletion | null> {
    return this.repository.findByUserId(userId);
  }

  reopenBlocked(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.repository.reopenBlocked(userId, this.clock.now(), tx);
  }

  // 정리 작업을 다시 올린다. 지난번 작업이 실패한 채 남아 있어도 같은 키로 새로 올라간다(스케줄러가 치운다).
  async schedule(userId: string, origin: 'REQUEST' | 'RESUME'): Promise<void> {
    try {
      await this.jobs.schedule(
        'account-deletion',
        { userId },
        this.clock.now(),
        accountDeletionJobKey(userId),
      );
    } catch (error) {
      if (origin === 'RESUME') throw error;
      // 탈퇴는 이미 접수돼 사용자는 로그아웃됐고 다시 요청할 수도 없다. 작업을 올리지 못했다고 오류로 돌려주면 안 되므로
      // 운영자에게 알려 resume-deletion으로 이어 가게 한다.
      this.logger.error(
        `탈퇴 정리 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      await this.alert(
        '[Cora] 회원 탈퇴 정리 작업을 올리지 못했어요',
        [
          `사용자: ${userId}`,
          '탈퇴는 접수됐고 로그인은 막혔지만 정리가 시작되지 않았어요. 작업 큐를 확인한 뒤:',
          `  yarn ops resume-deletion --user ${userId} --operator <이름> --reason <사유>`,
        ].join('\n'),
      );
    }
  }

  // 지금 막는 사유가 있으면 BLOCKED로 멈추고 true를 돌려준다.
  private async blockedNow(userId: string): Promise<boolean> {
    const findings = await this.collectBlockers(userId);
    if (findings.length === 0) return false;
    await this.block(userId, findings);
    return true;
  }

  private async block(
    userId: string,
    findings: DeletionBlockerFinding[],
  ): Promise<void> {
    const codes = findings.map((f) => f.blocker).join('+');
    await this.repository.setStatus(userId, 'BLOCKED', this.clock.now(), {
      lastErrorCode: `BLOCKED:${codes}`,
    });
    securityLog('ACCOUNT_DELETION_RESULT', {
      userId,
      result: 'DENIED',
      reason: `BLOCKED:${codes}`,
    });
    await this.alert(
      '[Cora] 탈퇴를 요청한 사용자에게 보관 중인 금액이 생겼어요',
      [
        `사용자: ${userId}`,
        `사유: ${codes}`,
        '탈퇴 요청 뒤에 상대가 오퍼를 수락·결제했거나 받을 금액이 생겼어요. 정리는 멈췄고 로그인은 막혀 있어요.',
        '협업을 확인하고 돈이 정리된 뒤 다시 돌리세요:',
        `  yarn ops resume-deletion --user ${userId} --operator <이름> --reason <사유>`,
      ].join('\n'),
    );
  }

  private async collectBlockers(
    userId: string,
  ): Promise<DeletionBlockerFinding[]> {
    const all: DeletionBlockerFinding[] = [];
    for (const participant of this.participants.list()) {
      all.push(...(await participant.blockers(userId)));
    }
    return all.sort(
      (a, b) =>
        BLOCKER_ORDER.indexOf(a.blocker) - BLOCKER_ORDER.indexOf(b.blocker),
    );
  }

  private messageOf(findings: DeletionBlockerFinding[]): string {
    return findings[0]?.message ?? FALLBACK_MESSAGE;
  }

  // 알림이 실패해도 정리 결과를 바꾸지 않는다(이미 DB에 상태가 남아 있다).
  private async alert(subject: string, body: string): Promise<void> {
    try {
      await this.operatorAlert.alert({ subject, body });
    } catch (error) {
      this.logger.error(
        `운영자 알림을 보내지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}

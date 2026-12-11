import { AccountDeletion, AccountDeletionStatus } from '@prisma/client';
import {
  AccountDeletionParticipant,
  DeletionBlockedError,
  DeletionBlockerFinding,
} from '../../core/account-deletion/account-deletion.participant';
import { DeletionParticipantRegistry } from '../../core/account-deletion/deletion-participant.registry';
import { DeletedUserGate } from '../../core/auth/deleted-user.gate';
import { DeletedUsersRepository } from '../../core/auth/deleted-users.repository';
import { SuspendedUserGate } from '../../core/auth/suspended-user.gate';
import { AppError } from '../../core/common/errors/app-error';
import { FakeAuthAdminAdapter } from '../../core/integrations/auth-admin/fake-auth-admin.adapter';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { FakeRealtimePublisher } from '../../../test/support/fake-realtime-publisher';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { Logger } from '@nestjs/common';
import { AccountDeletionRepository } from './account-deletion.repository';
import { AccountDeletionService } from './account-deletion.service';

const USER = '11111111-1111-4111-8111-111111111111';

// 손으로 쓴 가짜 저장소: 상태 한 줄만 메모리에 둔다.
class FakeAccountDeletionRepository {
  row: AccountDeletion | null = null;

  findByUserId(): Promise<AccountDeletion | null> {
    return Promise.resolve(this.row);
  }
  request(
    userId: string,
    now: Date,
  ): Promise<{ row: AccountDeletion; created: boolean }> {
    if (this.row) return Promise.resolve({ row: this.row, created: false });
    this.row = {
      id: 'row-1',
      userId,
      status: 'REQUESTED',
      requestedAt: now,
      doneAt: null,
      attempts: 0,
      lastErrorCode: null,
      createdAt: now,
      updatedAt: now,
    } as AccountDeletion;
    return Promise.resolve({ row: this.row, created: true });
  }
  cancelRequest(): Promise<boolean> {
    // 기록이 없는 것도 "되돌려졌다"다(동시에 온 다른 요청이 먼저 되돌렸다).
    const undo =
      this.row === null ||
      (this.row.status === 'REQUESTED' && this.row.attempts === 0);
    if (undo) this.row = null;
    return Promise.resolve(undo);
  }
  markStarted(): Promise<void> {
    if (this.row) this.row.attempts += 1;
    return Promise.resolve();
  }
  setStatus(
    _userId: string,
    status: AccountDeletionStatus,
    _now: Date,
    fields: { lastErrorCode?: string | null; doneAt?: Date } = {},
  ): Promise<void> {
    if (this.row) Object.assign(this.row, { status }, fields);
    return Promise.resolve();
  }
  recordFailure(_userId: string, lastErrorCode: string): Promise<void> {
    if (this.row) this.row.lastErrorCode = lastErrorCode;
    return Promise.resolve();
  }
}

class StubParticipant implements AccountDeletionParticipant {
  findings: DeletionBlockerFinding[] = [];
  // blockers를 부른 횟수. appearOnCall번째 부름부터 findings를 돌려주고 그 전에는 비어 있다(막는 사유가 뒤늦게 생기는 상황).
  blockerCalls = 0;
  appearOnCall = 1;
  cleaned = 0;
  failNext = false;
  blockNext = false;
  constructor(
    readonly name: string,
    readonly order?: number,
  ) {}
  blockers(): Promise<DeletionBlockerFinding[]> {
    this.blockerCalls += 1;
    return Promise.resolve(
      this.blockerCalls >= this.appearOnCall ? this.findings : [],
    );
  }
  cleanup(): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('boom'));
    }
    if (this.blockNext) {
      this.blockNext = false;
      return Promise.reject(new DeletionBlockedError(this.findings));
    }
    this.cleaned += 1;
    return Promise.resolve();
  }
}

class RecordingAlert extends OperatorAlertPort {
  readonly sent: { subject: string; body: string }[] = [];
  alert(input: { subject: string; body: string }): Promise<void> {
    this.sent.push(input);
    return Promise.resolve();
  }
}

describe('AccountDeletionService', () => {
  let repo: FakeAccountDeletionRepository;
  let first: StubParticipant;
  let second: StubParticipant;
  let authAdmin: FakeAuthAdminAdapter;
  let alert: RecordingAlert;
  let jobs: FakeJobScheduler;
  let realtime: FakeRealtimePublisher;
  let gate: DeletedUserGate;
  let suspended: boolean;
  let service: AccountDeletionService;

  beforeEach(() => {
    repo = new FakeAccountDeletionRepository();
    first = new StubParticipant('first', 10);
    second = new StubParticipant('second', 20);
    authAdmin = new FakeAuthAdminAdapter();
    alert = new RecordingAlert();
    jobs = new FakeJobScheduler(new JobHandlerRegistry());
    realtime = new FakeRealtimePublisher();
    suspended = false;
    const clock = new FakeClock();
    gate = new DeletedUserGate(
      {
        isDeleted: () => Promise.resolve(false),
      } as unknown as DeletedUsersRepository,
      clock,
    );
    service = new AccountDeletionService(
      repo as unknown as AccountDeletionRepository,
      { list: () => [first, second] } as unknown as DeletionParticipantRegistry,
      authAdmin,
      jobs,
      alert,
      gate,
      realtime,
      clock,
      {
        isSuspended: () => Promise.resolve(suspended),
      } as unknown as SuspendedUserGate,
    );
  });

  it('answers 409 with the first blocker message in a fixed priority', async () => {
    first.findings = [{ blocker: 'PAYOUT_PENDING', message: '지급 문구' }];
    second.findings = [{ blocker: 'MONEY_HELD', message: '보관 문구' }];
    const error = await service.request(USER).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).toBe('보관 문구');
    expect((error as AppError).details).toEqual({
      blockers: ['MONEY_HELD', 'PAYOUT_PENDING'],
    });
    expect(repo.row).toBeNull();
    expect(jobs.jobs).toHaveLength(0);
  });

  it('marks the user deleted at once, disconnects sockets and schedules one job per user', async () => {
    await expect(service.request(USER)).resolves.toEqual({
      status: 'REQUESTED',
    });
    await service.request(USER);
    await expect(gate.isDeleted(USER)).resolves.toBe(true);
    expect(realtime.disconnected).toEqual([USER, USER]);
    expect(jobs.pending().map((j) => j.jobKey)).toEqual([
      `account-deletion:${USER}`,
    ]);
  });

  it('marks the request log when a suspended user withdraws, and still accepts it', async () => {
    suspended = true;
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    await expect(service.request(USER)).resolves.toEqual({
      status: 'REQUESTED',
    });
    const lines = log.mock.calls.map((call: unknown[]) => String(call[0]));
    log.mockRestore();
    expect(
      lines.some(
        (line) =>
          line.includes('ACCOUNT_DELETION_REQUESTED') &&
          line.includes('REQUESTED:WHILE_SUSPENDED'),
      ),
    ).toBe(true);
  });

  it('leaves the plain status in the request log for a user who is not suspended', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    await service.request(USER);
    const lines = log.mock.calls.map((call: unknown[]) => String(call[0]));
    log.mockRestore();
    expect(lines.join('\n')).not.toContain('WHILE_SUSPENDED');
  });

  it('still accepts the request when the job cannot be scheduled and alerts the operator', async () => {
    jest.spyOn(jobs, 'schedule').mockRejectedValue(new Error('redis down'));
    await expect(service.request(USER)).resolves.toEqual({
      status: 'REQUESTED',
    });
    expect(alert.sent).toHaveLength(1);
    expect(alert.sent[0].body).toContain('resume-deletion');
  });

  it('cleans up in order, deletes the auth user and records DONE', async () => {
    await service.request(USER);
    await service.run(USER);
    expect(first.cleaned).toBe(1);
    expect(second.cleaned).toBe(1);
    expect(authAdmin.deleted).toEqual([USER]);
    expect(repo.row?.status).toBe('DONE');
    expect(repo.row?.doneAt).toBeInstanceOf(Date);
  });

  it('does nothing when the deletion is already done', async () => {
    await service.request(USER);
    await service.run(USER);
    await service.run(USER);
    expect(first.cleaned).toBe(1);
    expect(authAdmin.deleted).toEqual([USER]);
  });

  it('records the failing stage and alerts only on the final attempt', async () => {
    await service.request(USER);
    second.failNext = true;
    await expect(service.run(USER, { finalAttempt: false })).rejects.toThrow(
      'boom',
    );
    expect(repo.row?.lastErrorCode).toBe('FAILED:CLEANUP:second');
    expect(repo.row?.attempts).toBe(1);
    expect(alert.sent).toHaveLength(0);

    second.failNext = true;
    await expect(service.run(USER, { finalAttempt: true })).rejects.toThrow(
      'boom',
    );
    expect(repo.row?.attempts).toBe(2);
    expect(alert.sent).toHaveLength(1);
    expect(alert.sent[0].body).toContain('CLEANUP:second');
  });

  it('resumes from the auth step when cleanup already finished', async () => {
    await service.request(USER);
    jest
      .spyOn(authAdmin, 'deleteUser')
      .mockRejectedValueOnce(new Error('auth down'));
    await expect(service.run(USER, { finalAttempt: false })).rejects.toThrow();
    expect(repo.row?.status).toBe('CLEANED');
    expect(repo.row?.lastErrorCode).toBe('FAILED:AUTH_DELETE');

    await service.run(USER);
    // 정리는 다시 돌지 않고 인증 계정 삭제만 이어서 한다.
    expect(first.cleaned).toBe(1);
    expect(authAdmin.deleted).toEqual([USER]);
    expect(repo.row?.status).toBe('DONE');
  });

  it('stops as BLOCKED without throwing when money appears after the request', async () => {
    await service.request(USER);
    second.findings = [{ blocker: 'MONEY_HELD', message: '보관 문구' }];
    await expect(service.run(USER)).resolves.toBeUndefined();
    expect(repo.row?.status).toBe('BLOCKED');
    expect(repo.row?.lastErrorCode).toBe('BLOCKED:MONEY_HELD');
    expect(first.cleaned).toBe(0);
    expect(authAdmin.deleted).toEqual([]);
    expect(alert.sent).toHaveLength(1);
    // 멈춘 것은 다시 돌려도 그대로다(운영자가 풀기 전까지).
    await service.run(USER);
    expect(alert.sent).toHaveLength(1);
  });
  describe('blockers that appear late', () => {
    const held: DeletionBlockerFinding[] = [
      { blocker: 'MONEY_HELD', message: '보관 문구' },
    ];

    it('undoes the request and answers 409 when a blocker appears right after it was recorded', async () => {
      second.findings = held;
      // 1번째 부름(접수 전 확인)은 비어 있고 2번째(접수 직후 재확인)부터 사유가 있다.
      second.appearOnCall = 2;
      const error = await service.request(USER).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toBe('보관 문구');
      expect(repo.row).toBeNull();
      expect(jobs.jobs).toHaveLength(0);
      expect(realtime.disconnected).toEqual([]);
      await expect(gate.isDeleted(USER)).resolves.toBe(false);
    });

    it('does not accept a duplicate request on its own while the first one can still be undone', async () => {
      // 먼저 온 요청이 접수를 마치고 재확인 중이다(작업 전, 기록은 REQUESTED).
      await repo.request(USER, new Date());
      second.findings = held;
      second.appearOnCall = 2;
      const error = await service.request(USER).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect(repo.row).toBeNull();
      expect(jobs.jobs).toHaveLength(0);
      expect(realtime.disconnected).toEqual([]);
      await expect(gate.isDeleted(USER)).resolves.toBe(false);
    });

    it('still refuses a duplicate request whose twin already undid the record', async () => {
      // 먼저 온 요청이 되돌린 뒤(기록 없음)에 온 요청은 새로 접수하고 스스로 재확인한다.
      second.findings = held;
      second.appearOnCall = 2;
      await expect(service.request(USER)).rejects.toBeInstanceOf(AppError);
      second.appearOnCall = 1;
      await expect(service.request(USER)).rejects.toBeInstanceOf(AppError);
      expect(repo.row).toBeNull();
      expect(jobs.jobs).toHaveLength(0);
    });

    it('does not re-check a duplicate request once the job has started', async () => {
      await service.request(USER);
      await service.run(USER).catch(() => undefined);
      const calls = second.blockerCalls;
      await service.request(USER);
      // 작업이 시작되어 되돌릴 수 없는 접수는 접수 전 확인 한 번만 한다.
      expect(second.blockerCalls).toBe(calls + 1);
    });

    it('stops as BLOCKED and keeps the auth user when a blocker appears after cleanup but before the auth delete', async () => {
      second.findings = held;
      // 접수 전, 접수 직후, 작업 시작의 세 번은 비어 있고 정리 뒤 재확인(4번째)에서 나타난다.
      second.appearOnCall = 4;
      await service.request(USER);
      await expect(service.run(USER)).resolves.toBeUndefined();
      expect(first.cleaned).toBe(1);
      expect(second.cleaned).toBe(1);
      expect(repo.row).toMatchObject({
        status: 'BLOCKED',
        lastErrorCode: 'BLOCKED:MONEY_HELD',
      });
      expect(authAdmin.deleted).toEqual([]);
      expect(alert.sent).toHaveLength(1);
    });

    it('stops as BLOCKED without retrying when a participant finds money held while cleaning up', async () => {
      second.findings = held;
      // blockers는 계속 비어 있다(확인 뒤에 생긴 일). 정리 중에 참여자가 직접 만난다.
      second.appearOnCall = Number.MAX_SAFE_INTEGER;
      second.blockNext = true;
      await service.request(USER);
      await expect(service.run(USER, { finalAttempt: false })).resolves.toBe(
        undefined,
      );
      expect(repo.row?.status).toBe('BLOCKED');
      expect(authAdmin.deleted).toEqual([]);
      expect(alert.sent).toHaveLength(1);
      expect(alert.sent[0].body).toContain('MONEY_HELD');
    });

    it('looks again before deleting the auth user when it resumes from CLEANED', async () => {
      await service.request(USER);
      jest
        .spyOn(authAdmin, 'deleteUser')
        .mockRejectedValueOnce(new Error('auth down'));
      await expect(
        service.run(USER, { finalAttempt: false }),
      ).rejects.toThrow();
      expect(repo.row?.status).toBe('CLEANED');

      // 재시도 사이에 상대가 결제했다.
      second.findings = held;
      second.appearOnCall = 1;
      await expect(service.run(USER)).resolves.toBeUndefined();
      expect(repo.row?.status).toBe('BLOCKED');
      expect(authAdmin.deleted).toEqual([]);
    });
  });
});

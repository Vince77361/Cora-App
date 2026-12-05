import { AccountDeletion, AccountDeletionStatus } from '@prisma/client';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
} from '../../core/account-deletion/account-deletion.participant';
import { DeletionParticipantRegistry } from '../../core/account-deletion/deletion-participant.registry';
import { DeletedUserGate } from '../../core/auth/deleted-user.gate';
import { DeletedUsersRepository } from '../../core/auth/deleted-users.repository';
import { AppError } from '../../core/common/errors/app-error';
import { FakeAuthAdminAdapter } from '../../core/integrations/auth-admin/fake-auth-admin.adapter';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { FakeRealtimePublisher } from '../../../test/support/fake-realtime-publisher';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { AccountDeletionRepository } from './account-deletion.repository';
import { AccountDeletionService } from './account-deletion.service';

const USER = '11111111-1111-4111-8111-111111111111';

// 손으로 쓴 가짜 저장소: 상태 한 줄만 메모리에 둔다.
class FakeAccountDeletionRepository {
  row: AccountDeletion | null = null;

  findByUserId(): Promise<AccountDeletion | null> {
    return Promise.resolve(this.row);
  }
  request(userId: string, now: Date): Promise<AccountDeletion> {
    this.row ??= {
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
    return Promise.resolve(this.row);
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
  cleaned = 0;
  failNext = false;
  constructor(
    readonly name: string,
    readonly order?: number,
  ) {}
  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve(this.findings);
  }
  cleanup(): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('boom'));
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
  let service: AccountDeletionService;

  beforeEach(() => {
    repo = new FakeAccountDeletionRepository();
    first = new StubParticipant('first', 10);
    second = new StubParticipant('second', 20);
    authAdmin = new FakeAuthAdminAdapter();
    alert = new RecordingAlert();
    jobs = new FakeJobScheduler(new JobHandlerRegistry());
    realtime = new FakeRealtimePublisher();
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
});

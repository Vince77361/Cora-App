import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AccountDeletionService } from '../src/accounts/account-deletion/account-deletion.service';
import { CollaborationsDeletionParticipant } from '../src/collab/collaborations/collaborations-deletion.participant';
import { DeletionParticipantRegistry } from '../src/core/account-deletion/deletion-participant.registry';
import { DeletedUserGate } from '../src/core/auth/deleted-user.gate';
import { DeletedUsersRepository } from '../src/core/auth/deleted-users.repository';
import { ChannelBindingsRepository } from '../src/accounts/creators/channel-bindings.repository';
import { Clock } from '../src/core/common/clock';
import { AuthAdminPort } from '../src/core/integrations/auth-admin/auth-admin.port';
import { FakeAuthAdminAdapter } from '../src/core/integrations/auth-admin/fake-auth-admin.adapter';
import { OperatorAlertPort } from '../src/core/integrations/operator-alert/operator-alert.port';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { NotificationsDeletionParticipant } from '../src/core/notifications/notifications-deletion.participant';
import { RealtimePublisher } from '../src/core/realtime/realtime-publisher';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { settledStoreCollaboration } from './helpers/settled-collaborations';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakeRealtimePublisher } from './support/fake-realtime-publisher';
import { OTHER, USER_A } from './support/fake-token-verifier';

const ME = { Authorization: 'Bearer user-a' };
const OWNER = { Authorization: 'Bearer user-b' };
const DELETED_NAME = '탈퇴한 사용자';
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details: { blockers?: string[] } | null;
  };
}

describe('account deletion', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let jobs: FakeJobScheduler;
  let clock: FakeClock;
  let authAdmin: FakeAuthAdminAdapter;
  let alert: jest.SpyInstance;

  const withdraw = (headers: Record<string, string>) =>
    request(server).delete('/me').set(headers);
  const bearerOf = (userId: string) => ({
    Authorization: `Bearer uid:${userId}`,
  });
  const runJobs = (options?: { allowFailures?: boolean }) =>
    jobs.runDue(clock.now(), options);
  const rowOf = (userId: string) =>
    prisma.accountDeletion.findUniqueOrThrow({ where: { userId } });
  const errorOf = (res: request.Response) => (res.body as ErrorBody).error;

  // 탈퇴한 사용자는 프로세스 안에서 계속 거절된다(기억은 짧은 시간만 남는다). 시험끼리 섞이지 않게, 그리고 DB만으로도 거절하는지 보려고 비운다.
  const forgetDeletedUsers = () => {
    const gate = app.get<DeletedUserGate>(DeletedUserGate) as unknown as {
      known: Map<string, unknown>;
    };
    gate.known.clear();
  };

  // 크리에이터 프로필이 있는 새 사용자.
  async function newCreator(displayName = '모카'): Promise<string> {
    const id = randomUUID();
    await prisma.user.create({ data: { id, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: { userId: id, displayName, bio: '맛집 릴스를 만들어요', ...REGION },
    });
    return id;
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp([], { fakeRealtime: true });
    server = httpOf(app);
    jobs = app.get<FakeJobScheduler>(JobScheduler);
    clock = app.get<FakeClock>(Clock);
    authAdmin = app.get<FakeAuthAdminAdapter>(AuthAdminPort);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    jobs.jobs.length = 0;
    authAdmin.deleted.length = 0;
    forgetDeletedUsers();
    alert = jest.spyOn(app.get(OperatorAlertPort), 'alert');
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('registers exactly the expected participants in a fixed order', () => {
    expect(app.get(DeletionParticipantRegistry).names()).toEqual([
      'offers',
      'applications',
      'conversations',
      'devices',
      'notifications',
      'featured-posts',
      'place-links',
      'channel-bindings',
      'creator-profile',
      'stores',
      'collaborations',
      'instagram',
      'payouts',
      'sns-connections',
    ]);
  });

  it('refuses deletion while money is held for either party', async () => {
    await settledStoreCollaboration(app, prisma, { stage: 'COUNTING' });
    for (const headers of [ME, OWNER]) {
      const res = await withdraw(headers).expect(409);
      expect(errorOf(res)).toMatchObject({
        code: 'CONFLICT',
        message: '진행 중인 협업이 끝나면 탈퇴할 수 있어요.',
        details: { blockers: ['MONEY_HELD'] },
      });
    }
    // 아무것도 바뀌지 않았다.
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: USER_A } }))
        .deletedAt,
    ).toBeNull();
    expect(await prisma.accountDeletion.count()).toBe(0);
    expect(jobs.pending()).toHaveLength(0);
    await request(server).get('/me').set(ME).expect(200);
  });

  it('refuses deletion while a payout waits for an account', async () => {
    const collab = await settledStoreCollaboration(app, prisma);
    await prisma.payout.create({
      data: {
        collaborationId: collab.id,
        amount: 95000,
        idempotencyKey: `payout:${collab.id}`,
        // 2026-11-18(수) 10:00 한국 시간. 시험 시계는 11월 11일(수) 낮이라 다음 수요일이다.
        scheduledFor: new Date('2026-11-18T01:00:00.000Z'),
      },
    });
    const noAccount = await withdraw(ME).expect(409);
    expect(errorOf(noAccount)).toMatchObject({
      message: '받을 금액이 있어요. 계좌를 등록해 지급받은 뒤 탈퇴해 주세요.',
      details: { blockers: ['PAYOUT_PENDING'] },
    });

    await request(server)
      .put('/payout-account')
      .set(ME)
      .send({
        bankCode: '004',
        accountNumber: '110123456789',
        holderName: '김민지',
      })
      .expect(200);
    const waiting = await withdraw(ME).expect(409);
    expect(errorOf(waiting)).toMatchObject({
      message: '11월 18일 지급이 끝나면 탈퇴할 수 있어요.',
      details: { blockers: ['PAYOUT_PENDING'] },
    });

    // 지급이 끝나면 탈퇴할 수 있다.
    await prisma.payout.updateMany({
      data: { status: 'DONE', externalId: 'x' },
    });
    await withdraw(ME).expect(202);
  });

  it('rejects the token of a deleted user immediately', async () => {
    const userId = await newCreator();
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const headers = bearerOf(userId);
    await request(server).get('/me').set(headers).expect(200);

    const res = await withdraw(headers).expect(202);
    expect(res.body).toEqual({ status: 'REQUESTED' });

    // 같은 토큰이 바로 거절된다(인증 계정은 아직 그대로다). 응답은 다른 401과 같다.
    const rejected = await request(server).get('/me').set(headers).expect(401);
    expect(errorOf(rejected).code).toBe('UNAUTHENTICATED');
    expect(
      warn.mock.calls.some((call) => String(call[0]).includes('DELETED_USER')),
    ).toBe(true);
    // 다른 서버(기억이 없는 곳)에서도 DB의 탈퇴 시각으로 거절한다.
    forgetDeletedUsers();
    await request(server).get('/me').set(headers).expect(401);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: userId } }))
        .deletedAt,
    ).not.toBeNull();
    expect((await rowOf(userId)).status).toBe('REQUESTED');
    expect(jobs.pending().map((j) => j.jobKey)).toEqual([
      `account-deletion:${userId}`,
    ]);
  });

  it('tells the realtime layer to drop the sockets of a deleted user', async () => {
    const userId = await newCreator();
    await withdraw(bearerOf(userId)).expect(202);
    expect(
      app.get<FakeRealtimePublisher>(RealtimePublisher).disconnected,
    ).toContain(userId);
  });

  it('runs every participant and deletes the auth user', async () => {
    const userId = await newCreator();
    await prisma.notification.create({
      data: {
        userId,
        role: 'CREATOR',
        kind: 'OFFER_RECEIVED',
        tab: 'MATCHING',
        params: {},
        targetKind: 'OFFER',
      },
    });
    await prisma.instagramConnection.create({
      data: {
        creatorId: userId,
        handle: 'mocha',
        tokenEnc: 'sealed',
        refreshedAt: clock.now(),
      },
    });
    await prisma.snsConnection.create({
      data: {
        creatorId: userId,
        platform: 'INSTAGRAM',
        externalAccountId: 'ig-1',
        handle: 'mocha',
        scopes: ['basic'],
        accessTokenEnc: 'sealed',
        refreshTokenEnc: 'sealed',
        consentedAt: clock.now(),
      },
    });
    await prisma.payoutAccount.create({
      data: {
        creatorId: userId,
        bankCode: '004',
        accountNumberEnc: 'sealed',
        accountLast4: '6789',
        holderName: '김민지',
      },
    });
    await withdraw(bearerOf(userId)).expect(202);
    await runJobs();

    const row = await rowOf(userId);
    expect(row.status).toBe('DONE');
    expect(row.doneAt).not.toBeNull();
    expect(row.attempts).toBe(1);
    expect(authAdmin.deleted).toEqual([userId]);
    // 지급 계좌는 실명과 암호화한 번호를 비우고 은행·뒤 4자리만 남긴다.
    expect(
      await prisma.payoutAccount.findUniqueOrThrow({
        where: { creatorId: userId },
      }),
    ).toMatchObject({
      holderName: '',
      accountNumberEnc: '',
      accountLast4: '6789',
      bankCode: '004',
      deletedAt: expect.any(Date) as Date,
    });
    expect(
      (await prisma.creatorProfile.findUniqueOrThrow({ where: { userId } }))
        .displayName,
    ).toBe(DELETED_NAME);
    expect(
      (await prisma.creatorProfile.findUniqueOrThrow({ where: { userId } }))
        .bio,
    ).toBeNull();
    expect(
      await prisma.notification.count({ where: { userId, deletedAt: null } }),
    ).toBe(0);
    expect(
      await prisma.instagramConnection.count({ where: { creatorId: userId } }),
    ).toBe(0);
    const sns = await prisma.snsConnection.findFirstOrThrow({
      where: { creatorId: userId },
    });
    expect(sns).toMatchObject({
      status: 'REVOKED',
      accessTokenEnc: null,
      refreshTokenEnc: null,
    });
    // 사용자 행은 지우지 않는다.
    expect(await prisma.user.count({ where: { id: userId } })).toBe(1);
    expect(alert).not.toHaveBeenCalled();
  });

  it('deletes the YouTube channel binding of a deleted creator so a new account can bind the same channel', async () => {
    const userId = await newCreator();
    const bindings = app.get(ChannelBindingsRepository);
    await expect(
      bindings.create(userId, 'YOUTUBE', 'UC-same-channel'),
    ).resolves.toBe('CREATED');
    // 운영자가 이미 푼 묶음(soft delete)도 채널 id를 들고 있으므로 함께 지워진다.
    await prisma.creatorChannelBinding.create({
      data: {
        creatorId: userId,
        platform: 'YOUTUBE',
        externalId: 'UC-old-channel',
        deletedAt: clock.now(),
      },
    });
    const newcomer = await newCreator('라떼');
    // 탈퇴 전에는 다른 크리에이터가 같은 채널을 묶지 못한다.
    await expect(
      bindings.create(newcomer, 'YOUTUBE', 'UC-same-channel'),
    ).resolves.toBe('CONFLICT');

    await withdraw(bearerOf(userId)).expect(202);
    await runJobs();

    expect(
      await prisma.creatorChannelBinding.count({
        where: { creatorId: userId },
      }),
    ).toBe(0);
    await expect(
      bindings.create(newcomer, 'YOUTUBE', 'UC-same-channel'),
    ).resolves.toBe('CREATED');
  });

  it('finishes on a retry after a participant fails halfway', async () => {
    const userId = await newCreator();
    await withdraw(bearerOf(userId)).expect(202);
    const participant = app.get(NotificationsDeletionParticipant);
    jest
      .spyOn(participant, 'cleanup')
      .mockRejectedValueOnce(new Error('db hiccup'));

    await runJobs({ allowFailures: true });
    let row = await rowOf(userId);
    expect(row).toMatchObject({
      status: 'REQUESTED',
      attempts: 1,
      lastErrorCode: 'FAILED:CLEANUP:notifications',
    });
    expect(authAdmin.deleted).toEqual([]);
    // 앞 참여자(offers 등)는 이미 정리했고, 큐의 마지막 시도라 운영자에게 알렸다.
    expect(alert).toHaveBeenCalledTimes(1);

    // 큐가 다시 올린 작업이 처음부터 다시 돌아도 같은 결과다.
    await app.get(AccountDeletionService).schedule(userId, 'RESUME');
    await runJobs();
    row = await rowOf(userId);
    expect(row.status).toBe('DONE');
    expect(row.attempts).toBe(2);
    expect(authAdmin.deleted).toEqual([userId]);
    expect(
      (await prisma.creatorProfile.findUniqueOrThrow({ where: { userId } }))
        .displayName,
    ).toBe(DELETED_NAME);
  });

  it('stops as BLOCKED and alerts when money is held after the request', async () => {
    // 요청할 때는 막는 사유가 없다(user-a는 아직 협업이 없다).
    await prisma.user.create({ data: { id: USER_A, role: 'CREATOR' } });
    await withdraw(ME).expect(202);
    // 요청 뒤에 사장님이 오퍼를 수락·결제해 협업이 FUNDED가 됐다고 하자.
    await settledStoreCollaboration(app, prisma, { stage: 'COUNTING' });

    await runJobs();
    const row = await rowOf(USER_A);
    expect(row).toMatchObject({
      status: 'BLOCKED',
      lastErrorCode: 'BLOCKED:MONEY_HELD',
    });
    expect(authAdmin.deleted).toEqual([]);
    expect(
      (
        await prisma.creatorProfile.findUniqueOrThrow({
          where: { userId: USER_A },
        })
      ).displayName,
    ).not.toBe(DELETED_NAME);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringContaining('보관 중인 금액') as string,
      }),
    );
    // 멈춘 것은 다시 돌려도 그대로다(운영자가 풀기 전까지). 로그인은 계속 막혀 있다.
    await app.get(AccountDeletionService).schedule(USER_A, 'RESUME');
    await runJobs();
    expect((await rowOf(USER_A)).status).toBe('BLOCKED');
    expect(alert).toHaveBeenCalledTimes(1);
    await request(server).get('/me').set(ME).expect(401);
  });

  it('undoes the request and tells the user when money appears right after it was recorded', async () => {
    // 접수 전 확인은 사유가 없었고(상대가 아직 결제하기 전), 접수를 커밋한 직후 재확인에서 사유가 나타난다.
    await settledStoreCollaboration(app, prisma, { stage: 'COUNTING' });
    const collaborations = app.get(CollaborationsDeletionParticipant);
    jest.spyOn(collaborations, 'blockers').mockResolvedValueOnce([]);

    const res = await withdraw(ME).expect(409);
    expect(errorOf(res)).toMatchObject({
      message: '진행 중인 협업이 끝나면 탈퇴할 수 있어요.',
      details: { blockers: ['MONEY_HELD'] },
    });
    // 접수는 되돌려졌다: 탈퇴 시각도 진행 기록도 작업도 없고, 사용자는 로그인된 채다.
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: USER_A } }))
        .deletedAt,
    ).toBeNull();
    expect(await prisma.accountDeletion.count()).toBe(0);
    expect(jobs.pending()).toHaveLength(0);
    await request(server).get('/me').set(ME).expect(200);
  });

  it('does not leave the user locked out when another process read the deletion before the request was undone', async () => {
    await settledStoreCollaboration(app, prisma, { stage: 'COUNTING' });
    const collaborations = app.get(CollaborationsDeletionParticipant);
    const original = collaborations.blockers.bind(collaborations);
    // 다른 서버 프로세스의 게이트: 이 앱의 메모리를 공유하지 않고 DB만 읽는다.
    const otherProcess = new DeletedUserGate(
      app.get(DeletedUsersRepository),
      clock,
    );
    const inTheGap: boolean[] = [];
    jest
      .spyOn(collaborations, 'blockers')
      .mockResolvedValueOnce([])
      .mockImplementationOnce(async (id) => {
        // 접수는 커밋됐고 아직 되돌려지지 않은 틈이다: 같은 사용자의 다른 요청과 다른 프로세스가 DB에서 탈퇴를 읽는다.
        // 이 요청이 지나며 기억된 "탈퇴하지 않음"이 만료된 뒤라 게이트가 DB를 읽는다.
        clock.advance(6_000);
        await request(server).get('/me').set(ME).expect(401);
        inTheGap.push(await otherProcess.isDeleted(USER_A));
        return original(id);
      });

    await withdraw(ME).expect(409);

    expect(inTheGap).toEqual([true]);
    // 되돌린 프로세스는 바로 다시 받아들이고, 다른 프로세스는 짧은 기억이 지나면 받아들인다(재시작이 필요 없다).
    await request(server).get('/me').set(ME).expect(200);
    clock.advance(6_000);
    await expect(otherProcess.isDeleted(USER_A)).resolves.toBe(false);
  });

  it('refuses both of two simultaneous requests and leaves the user usable when a blocker appears', async () => {
    await settledStoreCollaboration(app, prisma, { stage: 'COUNTING' });
    const collaborations = app.get(CollaborationsDeletionParticipant);
    const original = collaborations.blockers.bind(collaborations);
    // 두 요청이 모두 접수 전 확인을 마친 뒤에야 둘 다 다음으로 간다(둘 다 비어 있는 답을 받는다).
    let arrived = 0;
    let open: () => void = () => undefined;
    const barrier = new Promise<void>((resolve) => {
      open = resolve;
    });
    jest.spyOn(collaborations, 'blockers').mockImplementation(async (id) => {
      if (arrived < 2) {
        arrived += 1;
        if (arrived === 2) open();
        await barrier;
        return [];
      }
      return original(id);
    });

    const [first, second] = await Promise.all([withdraw(ME), withdraw(ME)]);

    expect([first.status, second.status]).toEqual([409, 409]);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: USER_A } }))
        .deletedAt,
    ).toBeNull();
    expect(await prisma.accountDeletion.count()).toBe(0);
    expect(jobs.pending()).toHaveLength(0);
    await runJobs();
    expect(authAdmin.deleted).toEqual([]);
    await request(server).get('/me').set(ME).expect(200);
    expect(
      await new DeletedUserGate(
        app.get(DeletedUsersRepository),
        clock,
      ).isDeleted(USER_A),
    ).toBe(false);
  });

  it('stops as BLOCKED and leaves the offer and room alone when the offer cleanup meets a paid collaboration', async () => {
    // 확인(요청·작업 시작)은 사유를 못 봤는데(상대가 그 뒤에 결제), 오퍼 정리가 쌍을 잠갔을 때는 이미 결제가 끝나 있다.
    const collab = await settledStoreCollaboration(app, prisma, {
      stage: 'COUNTING',
    });
    // 결제 뒤에도 수락된 오퍼는 열린 채다(closedAt 없음).
    await prisma.offer.updateMany({ data: { closedAt: null } });
    const collaborations = app.get(CollaborationsDeletionParticipant);
    jest.spyOn(collaborations, 'blockers').mockResolvedValue([]);

    await withdraw(ME).expect(202);
    await runJobs();

    const row = await rowOf(USER_A);
    expect(row).toMatchObject({
      status: 'BLOCKED',
      lastErrorCode: 'BLOCKED:MONEY_HELD',
    });
    expect(authAdmin.deleted).toEqual([]);
    // 오퍼·협업·방은 그대로이고 프로필도 익명화되지 않았다.
    expect(
      (
        await prisma.collaboration.findUniqueOrThrow({
          where: { id: collab.id },
        })
      ).stage,
    ).toBe('COUNTING');
    expect(
      (
        await prisma.conversation.findUniqueOrThrow({
          where: { id: collab.conversationId },
        })
      ).status,
    ).toBe('OPEN');
    expect(
      (
        await prisma.creatorProfile.findUniqueOrThrow({
          where: { userId: USER_A },
        })
      ).displayName,
    ).not.toBe(DELETED_NAME);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it('stops as BLOCKED and keeps the auth user when money appears after cleanup but before the auth delete', async () => {
    const userId = await newCreator();
    const notifications = app.get(NotificationsDeletionParticipant);
    const original = notifications.cleanup.bind(notifications);
    // 정리 도중(작업 시작 확인 뒤)에 상대가 결제한 협업이 생긴다.
    jest.spyOn(notifications, 'cleanup').mockImplementationOnce(async (id) => {
      await original(id);
      await prisma.user.upsert({
        where: { id: OTHER },
        update: {},
        create: { id: OTHER, role: 'STORE' },
      });
      const store = await prisma.store.create({
        data: {
          ownerId: OTHER,
          status: 'PUBLISHED',
          name: '하루 한 컵',
          ...REGION,
        },
      });
      await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'COUNTING',
          commissionerId: OTHER,
          creatorId: userId,
          storeId: store.id,
          terms: {},
          settlementMethod: 'FIXED',
          fundedAt: clock.now(),
        },
      });
    });

    await withdraw(bearerOf(userId)).expect(202);
    await runJobs();

    expect(await rowOf(userId)).toMatchObject({
      status: 'BLOCKED',
      lastErrorCode: 'BLOCKED:MONEY_HELD',
    });
    expect(authAdmin.deleted).toEqual([]);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it('stops as BLOCKED and leaves the offer and room alone when the offer cleanup meets an open payment window', async () => {
    // 확인(요청·작업 시작) 뒤에 광고주가 결제창을 열었다: 단계는 아직 결제 전이지만 PG 승인이 곧 올 수 있다.
    const collab = await settledStoreCollaboration(app, prisma, {
      stage: 'COUNTING',
    });
    await prisma.collaboration.update({
      where: { id: collab.id },
      data: { stage: 'AWAITING_PAYMENT', fundedAt: null },
    });
    await prisma.offer.updateMany({ data: { closedAt: null } });
    await prisma.payment.create({
      data: {
        collaborationId: collab.id,
        amountEscrow: 100000,
        amountFee: 10000,
        feeRate: 10,
        method: 'CARD',
        status: 'PENDING',
        requestedAt: clock.now(),
      },
    });
    const collaborations = app.get(CollaborationsDeletionParticipant);
    jest.spyOn(collaborations, 'blockers').mockResolvedValue([]);

    await withdraw(ME).expect(202);
    await runJobs();

    expect(await rowOf(USER_A)).toMatchObject({
      status: 'BLOCKED',
      lastErrorCode: 'BLOCKED:MONEY_HELD',
    });
    expect(authAdmin.deleted).toEqual([]);
    expect(
      (
        await prisma.collaboration.findUniqueOrThrow({
          where: { id: collab.id },
        })
      ).stage,
    ).toBe('AWAITING_PAYMENT');
    expect(
      (
        await prisma.conversation.findUniqueOrThrow({
          where: { id: collab.conversationId },
        })
      ).status,
    ).toBe('OPEN');
    expect(
      (
        await prisma.creatorProfile.findUniqueOrThrow({
          where: { userId: USER_A },
        })
      ).displayName,
    ).not.toBe(DELETED_NAME);
  });

  it('keeps ledger, contracts and messages and shows the counterpart as 탈퇴한 사용자', async () => {
    const collab = await settledStoreCollaboration(app, prisma);
    await prisma.message.create({
      data: {
        conversationId: collab.conversationId,
        seq: 1,
        senderId: USER_A,
        clientId: 'c1',
        kind: 'TEXT',
        text: '촬영 일정 보내드릴게요',
      },
    });
    await prisma.conversation.update({
      where: { id: collab.conversationId },
      data: { lastSeq: 1, lastMessageAt: clock.now() },
    });
    const ledgerBefore = await prisma.ledgerEntry.count();
    const keepBefore = await prisma.keepEntry.count();

    await withdraw(ME).expect(202);
    await runJobs();
    expect((await rowOf(USER_A)).status).toBe('DONE');

    // 남는 것: 협업(계약 조건), 메시지, 장부, 보관함.
    expect(await prisma.collaboration.count({ where: { id: collab.id } })).toBe(
      1,
    );
    expect(
      await prisma.message.count({
        where: { conversationId: collab.conversationId },
      }),
    ).toBe(1);
    expect(await prisma.ledgerEntry.count()).toBe(ledgerBefore);
    expect(await prisma.keepEntry.count()).toBe(keepBefore);
    // 방은 읽기만 되고, 상대 화면에는 이름과 기본 그림 자리가 보인다.
    const rooms = (
      await request(server).get('/conversations').set(OWNER).expect(200)
    ).body as {
      id: string;
      status: string;
      counterpart: { name: string; photoUrl: string | null };
    }[];
    const room = rooms.find((r) => r.id === collab.conversationId);
    expect(room).toMatchObject({
      status: 'CLOSED',
      counterpart: { name: DELETED_NAME, photoUrl: null },
    });
    expect(
      (
        await prisma.conversation.findUniqueOrThrow({
          where: { id: collab.conversationId },
        })
      ).closedReason,
    ).toBe('USER_DELETED');
    // 닫힌 방에는 메시지를 더 보낼 수 없다.
    await request(server)
      .post(`/conversations/${collab.conversationId}/messages`)
      .set(OWNER)
      .send({ clientId: 'c2', text: '안녕하세요' })
      .expect((res) => expect(res.status).toBeGreaterThanOrEqual(400));
  });

  it('hides the copied name of a deleted user on system lines of the room but keeps the stored text', async () => {
    const collab = await settledStoreCollaboration(app, prisma);
    const line = (
      seq: number,
      systemCode: string,
      systemParams: Record<string, string | number>,
    ) =>
      prisma.message.create({
        data: {
          conversationId: collab.conversationId,
          seq,
          kind: 'SYSTEM',
          systemCode,
          systemParams,
        },
      });
    // USER_A는 크리에이터, OTHER는 광고주다. 새 줄(actorUserId 있음)과 옛 줄(by만 있음)을 둘 다 둔다.
    await line(1, 'OFFER_SENT', { name: '한그릇 라멘', actorUserId: OTHER });
    await line(2, 'OFFER_VERSION', {
      name: '모카 활동명',
      actorUserId: USER_A,
      version: 2,
    });
    await line(3, 'OFFER_ACCEPTED', { by: 'CREATOR', name: '모카 활동명' });
    await prisma.conversation.update({
      where: { id: collab.conversationId },
      data: { lastSeq: 3, lastMessageAt: clock.now() },
    });
    const read = async () =>
      (
        (
          await request(server)
            .get(`/conversations/${collab.conversationId}/messages`)
            .set(OWNER)
            .expect(200)
        ).body as { text: string }[]
      ).map((m) => m.text);
    // 탈퇴 전에는 쓴 때의 이름 그대로 보인다.
    expect(await read()).toEqual([
      '한그릇 라멘님이 제안을 보냈어요.',
      '모카 활동명님이 판본 2를 보냈어요.',
      '모카 활동명님이 오퍼를 수락했어요.',
    ]);

    await withdraw(ME).expect(202);
    await runJobs();
    expect((await rowOf(USER_A)).status).toBe('DONE');

    // 탈퇴한 크리에이터의 이름은 새 줄도 옛 줄도 가려지고, 남은 광고주의 이름은 그대로다.
    expect(await read()).toEqual([
      '한그릇 라멘님이 제안을 보냈어요.',
      '탈퇴한 사용자님이 판본 2를 보냈어요.',
      '탈퇴한 사용자님이 오퍼를 수락했어요.',
    ]);
    // 목록의 마지막 줄 미리보기도 같다.
    const rooms = (
      await request(server).get('/conversations').set(OWNER).expect(200)
    ).body as { id: string; lastMessage: { preview: string } | null }[];
    expect(
      rooms.find((r) => r.id === collab.conversationId)?.lastMessage?.preview,
    ).toBe('탈퇴한 사용자님이 오퍼를 수락했어요.');
    // 방 상세의 마지막 줄 미리보기도 같다.
    const detail = (
      await request(server)
        .get(`/conversations/${collab.conversationId}`)
        .set(OWNER)
        .expect(200)
    ).body as { lastMessage: { preview: string } | null };
    expect(detail.lastMessage?.preview).toBe(
      '탈퇴한 사용자님이 오퍼를 수락했어요.',
    );
    // 저장된 기록은 지우거나 바꾸지 않는다(법정 보관).
    expect(
      (
        await prisma.message.findFirstOrThrow({
          where: { conversationId: collab.conversationId, seq: 2 },
        })
      ).systemParams,
    ).toMatchObject({ name: '모카 활동명' });
  });

  it('anonymizes and unpublishes the store of a deleted owner', async () => {
    const collab = await settledStoreCollaboration(app, prisma, {
      storeName: '하루 한 컵',
    });
    await withdraw(OWNER).expect(202);
    await runJobs();
    const store = await prisma.store.findUniqueOrThrow({
      where: { id: collab.storeId },
    });
    expect(store.name).toBe(DELETED_NAME);
    expect(store.status).not.toBe('PUBLISHED');
    expect(await prisma.user.count({ where: { id: OTHER } })).toBe(1);
    // 상대(크리에이터)의 협업 기록은 그대로다.
    expect(await prisma.collaboration.count({ where: { id: collab.id } })).toBe(
      1,
    );
  });

  it('releases the naver place of a deleted owner so another store can link it', async () => {
    const collab = await settledStoreCollaboration(app, prisma, {
      storeName: '하루 한 컵',
    });
    const place = {
      source: 'NAVER_PLACE' as const,
      method: 'OWNER_LINK' as const,
      score: null,
    };
    await prisma.storePlaceLink.createMany({
      data: [
        {
          storeId: collab.storeId,
          externalId: '7001',
          status: 'LINKED',
          ...place,
        },
        {
          storeId: collab.storeId,
          externalId: '7002',
          status: 'PENDING',
          ...place,
        },
        {
          storeId: collab.storeId,
          externalId: '7003',
          status: 'REJECTED',
          ...place,
        },
      ],
    });
    // 다른 사장님의 가게는 건드리지 않는다.
    const otherOwner = randomUUID();
    await prisma.user.create({ data: { id: otherOwner, role: 'STORE' } });
    const otherStore = await prisma.store.create({
      data: {
        ownerId: otherOwner,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '다른 가게',
        ...REGION,
        defaultFormat: 'REELS',
        publishedAt: new Date(),
      },
    });
    await prisma.storePlaceLink.create({
      data: {
        storeId: otherStore.id,
        externalId: '7009',
        status: 'LINKED',
        ...place,
      },
    });

    await withdraw(OWNER).expect(202);
    await runJobs();

    const rows = await prisma.storePlaceLink.findMany({
      where: { storeId: collab.storeId },
      orderBy: { externalId: 'asc' },
    });
    expect(rows.map((r) => [r.externalId, r.status])).toEqual([
      ['7001', 'REVOKED'],
      ['7002', 'REVOKED'],
      ['7003', 'REJECTED'],
    ]);
    expect(
      (
        await prisma.storePlaceLink.findFirstOrThrow({
          where: { storeId: otherStore.id },
        })
      ).status,
    ).toBe('LINKED');
    // 같은 장소를 다른 가게가 LINKED로 잡을 수 있다(부분 유일 인덱스에 걸리지 않는다).
    await expect(
      prisma.storePlaceLink.create({
        data: {
          storeId: otherStore.id,
          externalId: '7001',
          status: 'LINKED',
          ...place,
        },
      }),
    ).resolves.toMatchObject({ status: 'LINKED' });
  });

  it('lets the same phone sign up again as a new user', async () => {
    // 전화번호는 Supabase 인증 계정에만 있고 이 서버의 users에는 없다. 인증 계정을 지우면 같은 번호로 가입해
    // 새 계정 ID를 받고, 새 ID의 users 행이 새로 생긴다(옛 행은 탈퇴한 채 남는다).
    const oldId = await newCreator();
    await withdraw(bearerOf(oldId)).expect(202);
    await runJobs();
    expect(authAdmin.deleted).toEqual([oldId]);

    const newId = randomUUID();
    const me = await request(server)
      .get('/me')
      .set(bearerOf(newId))
      .expect(200);
    expect(me.body).toMatchObject({ id: newId, role: null });
    await request(server).get('/me').set(bearerOf(oldId)).expect(401);
    expect(
      await prisma.user.count({ where: { id: { in: [oldId, newId] } } }),
    ).toBe(2);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: newId } })).deletedAt,
    ).toBeNull();
  });
});

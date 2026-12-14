import { Logger } from '@nestjs/common';
import { CancelRequest, Collaboration, Refund } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { CollaborationEndingsService } from '../keep/collaboration-endings.service';
import { Posting } from '../../money/ledger/ledger-postings';
import { LedgerService } from '../../money/ledger/ledger.service';
import { NotifyInput } from '../../core/notifications/notifications.service';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { OffersService } from '../offers/offers.service';
import { PaymentsService } from '../../money/payments/payments.service';
import { PayoutAccountsService } from '../../money/payout-accounts/payout-accounts.service';
import { DeliveriesService } from '../../money/settlements/deliveries.service';
import { RefundsService } from '../../money/settlements/refunds.service';
import { SettlementsRepository } from '../../money/settlements/settlements.repository';
import { StoresService } from '../../accounts/stores/stores.service';
import { TrackingLinksService } from '../tracking-links';
import { CancelRequestsRepository } from './cancel-requests.repository';
import { CollaborationsRepository } from './collaborations.repository';
import { CollaborationsService } from './collaborations.service';

const OWNER = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const STRANGER = '99999999-9999-4999-8999-999999999999';
const COLLAB = '33333333-3333-4333-8333-333333333333';
const OFFER = '44444444-4444-4444-8444-444444444444';
const STORE = '55555555-5555-4555-8555-555555555555';
// 한국 시간 2026-12-01 12:00.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

class Rolled<R> extends Error {
  constructor(readonly result: R) {
    super('rolled back');
  }
}

class FakeCollaborationsRepository extends CollaborationsRepository {
  row: Collaboration = collaboration();
  constructor() {
    super(null as never, null as never);
  }
  findById(id: string) {
    return Promise.resolve(id === this.row.id ? { ...this.row } : null);
  }
  listForParty() {
    return Promise.resolve([{ ...this.row }]);
  }
  // 대화방·계약 표는 이 spec이 보지 않는다(e2e가 확인한다).
  mapConversationIds() {
    return Promise.resolve(new Map<string, string>());
  }
  mapContractProgress() {
    return Promise.resolve(new Map<string, 'AWAITING_BRAND' | 'CONCLUDED'>());
  }
  // 납품 확인 행도 이 spec이 보지 않는다(e2e가 확인한다).
  mapDeliveries(): ReturnType<CollaborationsRepository['mapDeliveries']> {
    const none: Awaited<ReturnType<CollaborationsRepository['mapDeliveries']>> =
      new Map();
    return Promise.resolve(none);
  }
  advance(
    id: string,
    from: Collaboration['stage'],
    to: Collaboration['stage'],
  ) {
    if (id !== this.row.id || this.row.stage !== from) {
      return Promise.resolve(false);
    }
    this.row = { ...this.row, stage: to };
    return Promise.resolve(true);
  }
}

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현. 잠금과 조건부 갱신(SQL)은 e2e가 실제 DB로 확인한다.
class FakeCancelRequestsRepository extends CancelRequestsRepository {
  rows: CancelRequest[] = [];
  now: () => Date = () => T0;
  constructor() {
    super(null as never);
  }
  // 되돌리면 트랜잭션 안에서 바꾼 행도 되돌아와야 실제 DB와 같다.
  async transaction<T, R>(
    run: (tx: never, rollback: (result: R) => never) => Promise<T>,
  ): Promise<T | R> {
    const before = this.rows.map((row) => ({ ...row }));
    try {
      return await run(null as never, (result: R): never => {
        throw new Rolled(result);
      });
    } catch (error) {
      this.rows = before;
      if (error instanceof Rolled) return error.result as R;
      throw error;
    }
  }
  lockCollaboration() {
    return Promise.resolve();
  }
  findById(id: string) {
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }
  mapPendingFor(ids: string[], now: Date) {
    const map = new Map<string, CancelRequest>();
    for (const r of this.rows) {
      if (
        ids.includes(r.collaborationId) &&
        r.status === 'PENDING' &&
        r.expiresAt > now
      ) {
        map.set(r.collaborationId, r);
      }
    }
    return Promise.resolve(map);
  }
  findPending(collaborationId: string, now: Date) {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.collaborationId === collaborationId &&
          r.status === 'PENDING' &&
          r.expiresAt > now,
      ) ?? null,
    );
  }
  expireStale(collaborationId: string, now: Date) {
    for (const r of this.rows) {
      if (
        r.collaborationId === collaborationId &&
        r.status === 'PENDING' &&
        r.expiresAt <= now
      ) {
        r.status = 'EXPIRED';
      }
    }
    return Promise.resolve();
  }
  create(data: {
    collaborationId: string;
    requestedById: string;
    expiresAt: Date;
  }) {
    const row: CancelRequest = {
      id: `66666666-6666-4666-8666-66666666666${this.rows.length}`,
      status: 'PENDING',
      createdAt: T0,
      updatedAt: T0,
      deletedAt: null,
      ...data,
    };
    this.rows.push(row);
    return Promise.resolve(row);
  }
  accept(id: string, collaborationId: string, now: Date) {
    const row = this.rows.find(
      (r) =>
        r.id === id &&
        r.collaborationId === collaborationId &&
        r.status === 'PENDING' &&
        r.expiresAt > now,
    );
    if (row) row.status = 'ACCEPTED';
    return Promise.resolve(!!row);
  }
  expire(id: string) {
    const row = this.rows.find((r) => r.id === id && r.status === 'PENDING');
    if (row) row.status = 'EXPIRED';
    return Promise.resolve(!!row);
  }
}

class FakeSettlementsRepository extends SettlementsRepository {
  constructor() {
    super(null as never);
  }
  latestViewsFor() {
    return Promise.resolve(new Map<string, number>());
  }
  settlementsFor() {
    return Promise.resolve(new Map());
  }
  latestPayoutsFor() {
    return Promise.resolve(new Map());
  }
}

function collaboration(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: COLLAB,
    kind: 'STORE_OFFER',
    stage: 'FUNDED',
    commissionerId: OWNER,
    creatorId: CREATOR,
    offerId: OFFER,
    storeId: STORE,
    campaignId: null,
    terms: {
      format: 'REELS',
      rewardType: 'BOTH',
      voucherName: '2인 식사권',
      voucherValue: 40000,
      perViewAmount: 10,
      perViewCap: 100000,
    },
    settlementMethod: 'PER_VIEW',
    fundedAt: T0,
    submitDueAt: new Date(T0.getTime() + 14 * DAY),
    submittedUrl: null,
    submittedAt: null,
    platform: null,
    postKey: null,
    countingEndsAt: null,
    haltedReason: null,
    stageBeforeHalt: null,
    creatorNote: null,
    dropReason: null,
    droppedById: null,
    contractedAt: null,
    trackingLinkFound: null,
    extraRevisionsAllowed: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...over,
  };
}

function build() {
  const collaborations = new FakeCollaborationsRepository();
  const requests = new FakeCancelRequestsRepository();
  const clock = new FakeClock(T0);
  const scheduler = new FakeJobScheduler(new JobHandlerRegistry());
  const ledgerPosts: { key: string; postings: Posting[] }[] = [];
  const endedIds: string[] = [];
  const refundRequests: { amount: number; key: string }[] = [];
  const executed: string[] = [];
  const executeContexts: { finalAttempt: boolean }[] = [];
  const notified: NotifyInput[] = [];
  const state = { funded: true, executeFails: false, notifyFails: false };

  const refunds = {
    request: (_id: string, amount: number, key: string) => {
      refundRequests.push({ amount, key });
      return Promise.resolve({ id: 'refund-1' } as Refund);
    },
    findByKey: (key: string) =>
      Promise.resolve(
        refundRequests.some((r) => r.key === key)
          ? ({ id: 'refund-1' } as Refund)
          : null,
      ),
    execute: (id: string, context?: { finalAttempt: boolean }) => {
      executeContexts.push(context ?? { finalAttempt: true });
      if (state.executeFails) return Promise.reject(new Error('pg down'));
      executed.push(id);
      return Promise.resolve();
    },
  } as unknown as RefundsService;
  const payments = {
    fundedAmounts: () =>
      Promise.resolve(
        state.funded
          ? new Map([[COLLAB, { escrow: 100000, fee: 10000 }]])
          : new Map(),
      ),
  } as unknown as PaymentsService;
  const ledger = {
    post: (_id: string, postings: Posting[], key: string) => {
      ledgerPosts.push({ key, postings });
      return Promise.resolve('posted' as const);
    },
  } as unknown as LedgerService;
  const notifications = {
    notify: (input: NotifyInput) => {
      if (state.notifyFails) return Promise.reject(new Error('notify down'));
      notified.push(input);
      return Promise.resolve();
    },
  } as unknown as NotificationsService;
  const stores = {
    getOfferCard: () =>
      Promise.resolve({
        ownerId: OWNER,
        coverPhotoPath: null,
        summary: { id: STORE, name: '하루 한 컵', coverPhotoUrl: null },
        intro: null,
        bestShootingTime: null,
      }),
  } as unknown as StoresService;
  const creators = {
    getActor: () =>
      Promise.resolve({ userId: CREATOR, name: '모카', photoPath: null }),
    getSummary: () => Promise.resolve({ displayName: '모카', photoUrl: null }),
  } as unknown as CreatorsService;
  const offers = {
    expireUnpaid: () => Promise.resolve(),
  } as unknown as OffersService;
  const accounts = {
    hasAccount: () => Promise.resolve(false),
  } as unknown as PayoutAccountsService;

  // 추적 링크 주소는 서비스(공개 주소 설정)가 만든다. 여기서는 주소를 돌려주는 손 구현이고 부른 협업 id를 남긴다.
  const trackingUrlCalls: string[] = [];
  const trackingLinks = {
    urlFor: (id: string) => {
      trackingUrlCalls.push(id);
      return Promise.resolve(`https://api.cora.example/t/AbC123xyz0`);
    },
  };
  const service = new CollaborationsService(
    collaborations,
    requests,
    new FakeSettlementsRepository(),
    refunds,
    payments,
    accounts,
    ledger,
    offers,
    stores,
    creators,
    notifications,
    scheduler,
    clock,
    // 보관함 줄 만들기는 e2e(keep-endings)가 본다. 여기서는 불린 협업만 기록한다.
    {
      onEnded: (id: string) => {
        endedIds.push(id);
        return Promise.resolve();
      },
    } as unknown as CollaborationEndingsService,
    // 읽을 때 납품 확인은 e2e(deliveries)가 본다. 여기서는 확인할 것이 없는 것으로 둔다.
    {
      settleOverdueOnRead: () => Promise.resolve([]),
    } as unknown as DeliveriesService,
    trackingLinks as unknown as TrackingLinksService,
  );
  return {
    service,
    collaborations,
    requests,
    clock,
    scheduler,
    ledgerPosts,
    endedIds,
    refundRequests,
    executed,
    executeContexts,
    notified,
    state,
    trackingUrlCalls,
  };
}

const messageOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error.message;
    throw error;
  }
  return 'NO_ERROR';
};

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return 'NO_ERROR';
};

describe('CollaborationsService', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('counting unit and tracking link in the model', () => {
    const BLOG_TERMS = {
      format: 'BLOG',
      pieces: 1,
      voucherName: null,
      voucherValue: null,
      voucherPeople: null,
      fixedCash: 0,
      viewRatePerThousand: 200,
      perViewCap: 60000,
      usageRights: 'NONE',
    };

    it('names the counting unit in the terms: CLICK for a blog, VIEW for the rest', async () => {
      const blog = build();
      blog.collaborations.row = collaboration({ terms: BLOG_TERMS });
      const reels = build();

      expect((await blog.service.get(CREATOR, COLLAB)).terms?.countUnit).toBe(
        'CLICK',
      );
      expect((await reels.service.get(CREATOR, COLLAB)).terms?.countUnit).toBe(
        'VIEW',
      );
    });

    it('gives the tracking address only to the creator of a click-pay blog collaboration', async () => {
      const t = build();
      t.collaborations.row = collaboration({
        terms: BLOG_TERMS,
        trackingLinkFound: true,
      });

      const mine = await t.service.get(CREATOR, COLLAB);
      const owners = await t.service.get(OWNER, COLLAB);

      expect(mine.trackingUrl).toBe('https://api.cora.example/t/AbC123xyz0');
      expect(mine.trackingLinkFound).toBeNull();
      expect(owners.trackingUrl).toBeNull();
      expect(owners.trackingLinkFound).toBe(true);
      expect(t.trackingUrlCalls).toEqual([COLLAB]);
    });

    it('tells the owner a blog post without the link, and keeps unknown as null', async () => {
      const t = build();
      t.collaborations.row = collaboration({
        terms: BLOG_TERMS,
        trackingLinkFound: false,
      });
      expect((await t.service.get(OWNER, COLLAB)).trackingLinkFound).toBe(
        false,
      );

      t.collaborations.row = collaboration({ terms: BLOG_TERMS });
      expect((await t.service.get(OWNER, COLLAB)).trackingLinkFound).toBeNull();
    });

    it('has no tracking address for a collaboration that counts views, and does not even look for one', async () => {
      const t = build();

      const mine = await t.service.get(CREATOR, COLLAB);

      expect(mine.trackingUrl).toBeNull();
      expect(mine.trackingLinkFound).toBeNull();
      expect(t.trackingUrlCalls).toEqual([]);
    });
  });

  describe('cancel by the creator', () => {
    it('cancels with a full refund of escrow and fee, then notifies the owner', async () => {
      const t = build();
      const model = await t.service.cancel(CREATOR, COLLAB);

      expect(model.stage).toBe('CANCELLED');
      expect(t.ledgerPosts).toHaveLength(1);
      expect(t.ledgerPosts[0].key).toBe(`cancel:${COLLAB}`);
      expect(
        t.ledgerPosts[0].postings.map((p) => [p.debit, p.credit, p.amount]),
      ).toEqual([
        ['ESCROW', 'STORE_REFUND', 100000],
        ['FEE_REVENUE', 'STORE_REFUND', 10000],
      ]);
      expect(t.refundRequests).toEqual([
        { amount: 110000, key: `cancel-refund:${COLLAB}` },
      ]);
      expect(t.executed).toEqual(['refund-1']);
      // 끝난 협업을 보관함 줄 만들기에 알린다(같은 트랜잭션 안에서 한 번).
      expect(t.endedIds).toEqual([COLLAB]);
      expect(t.notified).toEqual([
        {
          userId: OWNER,
          role: 'STORE',
          kind: 'CREATOR_CANCELLED',
          actor: { userId: CREATOR, name: '모카', photoPath: null },
          params: { amount: 110000 },
          target: { kind: 'COLLABORATION', id: COLLAB },
          dedupeKey: `cancelled:${COLLAB}`,
        },
      ]);
    });

    it('cancels the deadline jobs with the same keys the funding path uses', async () => {
      const t = build();
      for (const key of [
        `refund-unsubmitted:${COLLAB}`,
        `submit-reminder:${COLLAB}:3`,
        `submit-reminder:${COLLAB}:1`,
      ]) {
        await t.scheduler.schedule(
          'submit-reminder',
          { collaborationId: COLLAB },
          new Date(T0.getTime() + DAY),
          key,
        );
      }
      await t.service.cancel(CREATOR, COLLAB);
      expect(t.scheduler.pending()).toEqual([]);
    });

    it('moves no money for a voucher-only offer and says nothing about a refund', async () => {
      const t = build();
      t.state.funded = false;
      t.collaborations.row = collaboration({ settlementMethod: 'NONE' });
      await t.service.cancel(CREATOR, COLLAB);
      expect(t.collaborations.row.stage).toBe('CANCELLED');
      expect(t.ledgerPosts).toEqual([]);
      expect(t.refundRequests).toEqual([]);
      expect(t.notified[0]).toMatchObject({
        kind: 'CREATOR_CANCELLED',
        params: { amount: 0 },
      });
    });

    it('refuses while counting and moves nothing', async () => {
      const t = build();
      t.collaborations.row = collaboration({ stage: 'COUNTING' });
      expect(await codeOf(t.service.cancel(CREATOR, COLLAB))).toBe('CONFLICT');
      expect(t.collaborations.row.stage).toBe('COUNTING');
      expect(t.ledgerPosts).toEqual([]);
      expect(t.notified).toEqual([]);
    });

    it('says submitting blocks the cancel only when a link was submitted', async () => {
      const submitted = '링크를 제출한 뒤에는 협업을 그만둘 수 없어요.';
      const other = '지금은 협업을 그만둘 수 없어요.';
      const t = build();
      t.collaborations.row = collaboration({ stage: 'COUNTING' });
      expect(await messageOf(t.service.cancel(CREATOR, COLLAB))).toBe(
        submitted,
      );
      // 조회수 집계 중에 멈춘 협업은 제출한 것이다.
      t.collaborations.row = collaboration({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        submittedAt: T0,
      });
      expect(await messageOf(t.service.cancel(CREATOR, COLLAB))).toBe(
        submitted,
      );
      // 제출 전(FUNDED)에 멈춘 협업에는 제출 이야기를 하지 않는다.
      t.collaborations.row = collaboration({
        stage: 'HALTED',
        stageBeforeHalt: 'FUNDED',
      });
      expect(await messageOf(t.service.cancel(CREATOR, COLLAB))).toBe(other);
      t.collaborations.row = collaboration({ stage: 'SETTLED' });
      expect(await messageOf(t.service.cancel(CREATOR, COLLAB))).toBe(other);
    });

    it('schedules a retry job right away and keeps it when the first attempt fails', async () => {
      const t = build();
      t.state.executeFails = true;
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      await t.service.cancel(CREATOR, COLLAB);
      // 인라인 시도가 실패하면 작업이 남는다. 이 시도는 마지막이 아니라 경보를 내지 않는다.
      expect(t.scheduler.pending()).toMatchObject([
        {
          name: 'cancel-refund',
          jobKey: `cancel-refund:${COLLAB}`,
          runAt: T0,
          payload: { collaborationId: COLLAB },
        },
      ]);
      expect(t.executeContexts).toEqual([{ finalAttempt: false }]);
    });

    it('retries the refund in the job and does nothing without a pending row', async () => {
      const t = build();
      await t.service.retryCancelRefund('77777777-7777-4777-8777-777777777777');
      expect(t.executed).toEqual([]);
      await t.service.cancel(CREATOR, COLLAB);
      t.executed.length = 0;
      await t.service.retryCancelRefund(COLLAB, { finalAttempt: true });
      expect(t.executed).toEqual(['refund-1']);
      expect(t.executeContexts.at(-1)).toEqual({ finalAttempt: true });
    });

    it('answers 403 to the owner and 404 to a stranger', async () => {
      const t = build();
      expect(await codeOf(t.service.cancel(OWNER, COLLAB))).toBe('FORBIDDEN');
      expect(await codeOf(t.service.cancel(STRANGER, COLLAB))).toBe(
        'NOT_FOUND',
      );
      expect(await codeOf(t.service.cancel(CREATOR, 'not-a-uuid'))).toBe(
        'NOT_FOUND',
      );
      expect(t.collaborations.row.stage).toBe('FUNDED');
    });

    it('does not move money twice when cancelled twice', async () => {
      const t = build();
      await t.service.cancel(CREATOR, COLLAB);
      expect(await codeOf(t.service.cancel(CREATOR, COLLAB))).toBe('CONFLICT');
      expect(t.ledgerPosts).toHaveLength(1);
      expect(t.refundRequests).toHaveLength(1);
      expect(t.notified).toHaveLength(1);
      expect(t.endedIds).toEqual([COLLAB]);
    });

    it('keeps the cancellation when the refund call or the notification fails', async () => {
      const t = build();
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      t.state.executeFails = true;
      t.state.notifyFails = true;
      const model = await t.service.cancel(CREATOR, COLLAB);
      expect(model.stage).toBe('CANCELLED');
      // 환급 행은 남아 운영 명령으로 다시 보낼 수 있다.
      expect(t.refundRequests).toHaveLength(1);
    });
  });

  describe('cancel requests', () => {
    it('lets the owner request for 3 days and schedules the expiry job', async () => {
      const t = build();
      const model = await t.service.requestCancel(OWNER, COLLAB);
      const expiresAt = new Date(T0.getTime() + 3 * DAY);
      expect(model.cancelRequest).toMatchObject({
        requestedByMe: true,
        expiresAt: expiresAt.toISOString(),
      });
      const request = t.requests.rows[0];
      expect(t.scheduler.pending()).toMatchObject([
        {
          name: 'cancel-request-expiry',
          jobKey: `cancel-request:${request.id}`,
          runAt: expiresAt,
          payload: { cancelRequestId: request.id },
        },
      ]);
      expect(t.notified).toEqual([
        {
          userId: CREATOR,
          role: 'CREATOR',
          kind: 'CANCEL_REQUESTED',
          actor: { userId: OWNER, name: '하루 한 컵', photoPath: null },
          target: { kind: 'COLLABORATION', id: COLLAB },
          dedupeKey: `cancel-requested:${request.id}`,
        },
      ]);
    });

    it('refuses a second pending request but allows one after the first expired', async () => {
      const t = build();
      await t.service.requestCancel(OWNER, COLLAB);
      expect(await codeOf(t.service.requestCancel(OWNER, COLLAB))).toBe(
        'CONFLICT',
      );
      t.clock.set(new Date(T0.getTime() + 3 * DAY));
      await t.service.requestCancel(OWNER, COLLAB);
      expect(t.requests.rows.map((r) => r.status)).toEqual([
        'EXPIRED',
        'PENDING',
      ]);
    });

    it('answers 403 to the creator and 409 once the link is submitted', async () => {
      const t = build();
      expect(await codeOf(t.service.requestCancel(CREATOR, COLLAB))).toBe(
        'FORBIDDEN',
      );
      t.collaborations.row = collaboration({ stage: 'COUNTING' });
      expect(await codeOf(t.service.requestCancel(OWNER, COLLAB))).toBe(
        'CONFLICT',
      );
      expect(t.requests.rows).toEqual([]);
    });

    it('lets the creator accept, which cancels like a direct cancel and marks the request ACCEPTED', async () => {
      const t = build();
      await t.service.requestCancel(OWNER, COLLAB);
      const request = t.requests.rows[0];
      expect(
        await codeOf(t.service.acceptCancel(OWNER, COLLAB, request.id)),
      ).toBe('FORBIDDEN');

      const model = await t.service.acceptCancel(CREATOR, COLLAB, request.id);
      expect(model.stage).toBe('CANCELLED');
      expect(t.requests.rows[0].status).toBe('ACCEPTED');
      expect(t.ledgerPosts[0].key).toBe(`cancel:${COLLAB}`);
      expect(t.refundRequests).toEqual([
        { amount: 110000, key: `cancel-refund:${COLLAB}` },
      ]);
      expect(t.notified.map((n) => [n.kind, n.userId, n.dedupeKey])).toEqual([
        ['CANCEL_REQUESTED', CREATOR, `cancel-requested:${request.id}`],
        ['CREATOR_CANCELLED', OWNER, `cancelled:${COLLAB}`],
      ]);
    });

    it('cannot accept an expired request or one from another collaboration', async () => {
      const t = build();
      await t.service.requestCancel(OWNER, COLLAB);
      const request = t.requests.rows[0];
      t.clock.set(new Date(T0.getTime() + 3 * DAY));
      expect(
        await codeOf(t.service.acceptCancel(CREATOR, COLLAB, request.id)),
      ).toBe('CONFLICT');
      expect(t.collaborations.row.stage).toBe('FUNDED');
      expect(t.ledgerPosts).toEqual([]);

      t.requests.rows[0] = {
        ...request,
        collaborationId: '77777777-7777-4777-8777-777777777777',
      };
      expect(
        await codeOf(t.service.acceptCancel(CREATOR, COLLAB, request.id)),
      ).toBe('NOT_FOUND');
    });

    it('expires only a pending request when the expiry job runs', async () => {
      const t = build();
      await t.service.requestCancel(OWNER, COLLAB);
      const request = t.requests.rows[0];
      await t.service.expireCancelRequest(request.id);
      expect(t.requests.rows[0].status).toBe('EXPIRED');

      t.requests.rows[0].status = 'ACCEPTED';
      await t.service.expireCancelRequest(request.id);
      expect(t.requests.rows[0].status).toBe('ACCEPTED');
    });
  });
});

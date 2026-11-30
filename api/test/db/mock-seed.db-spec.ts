import { DEV_ACCOUNTS } from '../../seed/lib/dev-accounts';
import {
  assertBalanced,
  balances,
} from '../../src/money/ledger/ledger-postings';
import { runMockSeed } from '../../seed/lib/mock-seed';
import { PrismaMockSeedDb } from '../../seed/lib/mock-seed-db';
import { FakeClock } from '../support/fake-clock';
import { FakeStoragePort } from '../support/fake-storage.port';
import { prisma } from './setup-db';

const OTHER_OWNER = '55555555-5555-4555-8555-555555555551';
const OTHER_CREATOR = '55555555-5555-4555-8555-555555555552';

const accountIds = new Map(
  DEV_ACCOUNTS.map((a, i) => [
    a.phone,
    `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  ]),
);

const run = () =>
  runMockSeed(
    {
      db: new PrismaMockSeedDb(prisma),
      storage: new FakeStoragePort(),
      clock: new FakeClock(),
      log: () => undefined,
    },
    accountIds,
  );

beforeEach(async () => {
  await prisma.user.createMany({
    data: [
      ...DEV_ACCOUNTS.map((a) => ({
        id: accountIds.get(a.phone) as string,
        role: a.role,
      })),
      { id: OTHER_OWNER, role: 'STORE' },
      { id: OTHER_CREATOR, role: 'CREATOR' },
    ],
  });
});

describe('PrismaMockSeedDb', () => {
  it('creates the store, profiles, applicants, proposals and the settled collaboration', async () => {
    await run();

    expect(await prisma.creatorProfile.count()).toBe(5);
    const store = await prisma.store.findUniqueOrThrow({
      where: { ownerId: accountIds.get('010-0000-0001') as string },
    });
    expect(store).toMatchObject({
      status: 'PUBLISHED',
      onboardingStep: 'DONE',
      slug: 'hangeureut-ramen',
      recruitLine: '첫 숟가락 릴스',
      trialPostCount: 9,
    });
    expect(store.tags).toEqual(['진한국물', '바좌석', '조용한오후']);
    expect(await prisma.storeSourceLink.count()).toBe(3);
    const applications = await prisma.application.findMany({
      where: { status: 'APPLIED' },
    });
    expect(applications).toHaveLength(5);
    expect(applications.filter((a) => a.pitch !== null)).toHaveLength(3);
    // 제안 7건: 상대 차례 3, 합의 완료 3(정산이 끝난 협업 하나와 납품 확인 대기 협업 둘), 일정이 맞지 않아 종료 1.
    expect(await prisma.offer.count()).toBe(7);
    expect(await prisma.offer.count({ where: { status: 'SENT' } })).toBe(3);
    expect(await prisma.offerVersion.count()).toBe(8);
    expect(await prisma.creatorSeries.count()).toBe(3);
  });

  it('settles one collaboration whose ledger is balanced and money rows are done', async () => {
    await run();

    const collaboration = await prisma.collaboration.findFirstOrThrow({
      where: { stage: 'SETTLED' },
      include: { settlement: true, payouts: true, refunds: true, offer: true },
    });
    expect(collaboration.stage).toBe('SETTLED');
    expect(collaboration.settlement).toMatchObject({
      finalViews: 12500,
      payoutAmount: 25000,
      refundAmount: 35000,
      status: 'CONFIRMED',
      viewPayAmount: 25000,
      fixedCashAmount: 0,
      confirmedBy: 'AUTO',
      usualViews: 4000,
      multiplierTenths: 31,
    });
    expect(collaboration.payouts).toMatchObject([
      { amount: 25000, status: 'DONE' },
    ]);
    expect(collaboration.refunds).toMatchObject([
      { amount: 35000, status: 'DONE' },
    ]);
    expect(collaboration.offer?.closedAt).not.toBeNull();
    expect(await prisma.viewSnapshot.count()).toBe(8);
    const entries = await prisma.ledgerEntry.findMany({
      where: { collaborationId: collaboration.id },
    });
    expect(() => assertBalanced(entries)).not.toThrow();
    expect(balances(entries).ESCROW).toBe(0);
  });

  it('seeds one pending delivery for a voucher only offer and one for fixed cash', async () => {
    await run();

    const pending = await prisma.collaboration.findMany({
      where: { stage: 'COUNTING' },
      include: {
        deliveryConfirmation: true,
        payments: true,
        ledgerEntries: true,
        settlement: true,
        offer: true,
      },
    });
    expect(pending).toHaveLength(2);
    const voucher = pending.find((c) => c.settlementMethod === 'NONE');
    const fixed = pending.find((c) => c.settlementMethod === 'FIXED');
    if (!voucher || !fixed)
      throw new Error('납품 확인 대기 협업 둘이 아니에요.');

    // 제공 혜택만: 링크를 냈고, 확인 대기가 제출 + 48시간이며, 돈 행도 측정 기간도 없다.
    expect(voucher.submittedUrl).not.toBeNull();
    expect(voucher.deliveryConfirmation).toMatchObject({ status: 'PENDING' });
    expect(
      (voucher.deliveryConfirmation?.confirmDueAt.getTime() as number) -
        (voucher.submittedAt?.getTime() as number),
    ).toBe(48 * 60 * 60 * 1000);
    expect(voucher.countingEndsAt).toBeNull();
    expect(voucher.payments).toHaveLength(0);
    expect(voucher.ledgerEntries).toHaveLength(0);
    expect(voucher.settlement).toBeNull();

    // 고정 현금: 에스크로에 5만 원이 보관 중이고(장부 균형), 측정은 제출 + 7일, 확인 대기가 제출 + 48시간이다.
    expect(fixed.deliveryConfirmation).toMatchObject({ status: 'PENDING' });
    expect(
      (fixed.deliveryConfirmation?.confirmDueAt.getTime() as number) -
        (fixed.submittedAt?.getTime() as number),
    ).toBe(48 * 60 * 60 * 1000);
    expect(
      (fixed.countingEndsAt?.getTime() as number) -
        (fixed.submittedAt?.getTime() as number),
    ).toBe(7 * 24 * 60 * 60 * 1000);
    expect(fixed.payments).toMatchObject([
      { status: 'APPROVED', amountEscrow: 50000, amountFee: 5000 },
    ]);
    expect(() => assertBalanced(fixed.ledgerEntries)).not.toThrow();
    expect(balances(fixed.ledgerEntries).ESCROW).toBe(50000);
    expect(fixed.settlement).toBeNull();

    // 둘 다 사장님 0001이 맡긴 협업이고, 오퍼는 수락됐지만 협업이 안 끝나 열려 있다.
    for (const c of pending) {
      expect(c.commissionerId).toBe(accountIds.get('010-0000-0001'));
      expect(c.offer).toMatchObject({ status: 'ACCEPTED', closedAt: null });
    }
  });

  it('clears the delivery confirmations and keep entries of seed collaborations but keeps a foreign one', async () => {
    await run();
    const noodle = accountIds.get('010-0000-0006') as string;
    const owner = accountIds.get('010-0000-0001') as string;
    const seeded = await prisma.collaboration.findMany({
      where: { stage: 'COUNTING' },
    });
    // 시연 중 사장님이 "납품 확인"을 눌러 확인 행이 바뀌고 보관함 줄이 생겼다.
    await prisma.deliveryConfirmation.updateMany({
      where: { collaborationId: { in: seeded.map((c) => c.id) } },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    });
    await prisma.keepEntry.create({
      data: {
        ownerId: owner,
        counterpartId: noodle,
        collaborationId: seeded[0].id,
        kind: 'COMPLETED',
        endedAt: new Date(),
      },
    });
    // 끝난 협업이라 양쪽이 회고를 남겼다(회고는 가게 오퍼 협업에도 쓸 수 있다).
    await prisma.retrospective.createMany({
      data: [owner, noodle].map((authorId) => ({
        collaborationId: seeded[0].id,
        authorId,
        wantAgain: true,
      })),
    });
    const otherStore = await prisma.store.create({
      data: { ownerId: OTHER_OWNER },
    });
    const foreign = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'COUNTING',
        commissionerId: OTHER_OWNER,
        creatorId: noodle,
        storeId: otherStore.id,
        terms: {},
        settlementMethod: 'NONE',
        submittedUrl: 'https://www.instagram.com/reel/ForeignOne/',
      },
    });
    await prisma.deliveryConfirmation.create({
      data: { collaborationId: foreign.id, confirmDueAt: new Date() },
    });

    await expect(run()).resolves.toBeUndefined();

    // 시드 협업의 확인 행은 지워지고 새로 만들어져 다시 대기다. 남의 협업의 확인 행은 그대로다.
    const rows = await prisma.deliveryConfirmation.findMany({
      where: { collaboration: { storeId: { not: otherStore.id } } },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'PENDING')).toBe(true);
    expect(await prisma.keepEntry.count()).toBe(0);
    expect(await prisma.retrospective.count()).toBe(0);
    // 같은 개수로 다시 만들어진다(두 번째 시드가 FK로 실패하지 않았다).
    expect(
      await prisma.collaboration.count({ where: { stage: 'COUNTING' } }),
    ).toBe(3);
    expect(
      await prisma.collaboration.count({
        where: { storeId: { not: otherStore.id } },
      }),
    ).toBe(3);
    expect(
      await prisma.deliveryConfirmation.count({
        where: { collaborationId: foreign.id },
      }),
    ).toBe(1);
    expect(
      await prisma.collaboration.count({ where: { id: foreign.id } }),
    ).toBe(1);
  });

  it('keeps a collaboration of another store even when it has the same submitted link as a seed one', async () => {
    await run();
    const noodle = accountIds.get('010-0000-0006') as string;
    const seededCash = await prisma.collaboration.findFirstOrThrow({
      where: { settlementMethod: 'FIXED' },
    });
    const otherStore = await prisma.store.create({
      data: { ownerId: OTHER_OWNER },
    });
    // 남의 가게의 협업이 시드와 같은 링크를 냈다. 가게가 달라 시드가 찾아 지우면 안 된다.
    const sameLink = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'COUNTING',
        commissionerId: OTHER_OWNER,
        creatorId: noodle,
        storeId: otherStore.id,
        terms: {},
        settlementMethod: 'NONE',
        submittedUrl: seededCash.submittedUrl,
      },
    });

    await expect(run()).resolves.toBeUndefined();

    expect(
      await prisma.collaboration.count({ where: { id: sameLink.id } }),
    ).toBe(1);
    // 시드 협업은 새로 만들어져 모두 셋이다(남의 것 제외).
    expect(
      await prisma.collaboration.count({
        where: { storeId: { not: otherStore.id } },
      }),
    ).toBe(3);
  });

  it('keeps the same row counts when run twice and ids of store and profiles', async () => {
    await run();
    const store = await prisma.store.findFirstOrThrow();

    await run();

    expect((await prisma.store.findFirstOrThrow()).id).toBe(store.id);
    expect(await prisma.store.count()).toBe(1);
    expect(await prisma.creatorProfile.count()).toBe(5);
    expect(await prisma.storeSourceLink.count()).toBe(3);
    expect(await prisma.application.count()).toBe(5);
    expect(await prisma.offer.count()).toBe(7);
    expect(await prisma.offerVersion.count()).toBe(8);
    expect(await prisma.collaboration.count()).toBe(3);
    expect(await prisma.deliveryConfirmation.count()).toBe(2);
    expect(await prisma.payment.count()).toBe(2);
    expect(await prisma.ledgerEntry.count()).toBe(6);
    expect(await prisma.settlement.count()).toBe(1);
    expect(await prisma.payout.count()).toBe(1);
    expect(await prisma.refund.count()).toBe(1);
    expect(await prisma.creatorSeries.count()).toBe(3);
  });

  it('clears the captures and disputes of the seeded collaboration but keeps those of a foreign one', async () => {
    await run();
    const seeded = await prisma.collaboration.findFirstOrThrow({
      where: { stage: 'SETTLED' },
    });
    const noodle = accountIds.get('010-0000-0006') as string;
    const otherStore = await prisma.store.create({
      data: { ownerId: OTHER_OWNER },
    });
    const foreign = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'SETTLED',
        commissionerId: OTHER_OWNER,
        creatorId: noodle,
        storeId: otherStore.id,
        terms: {},
        settlementMethod: 'PER_VIEW',
      },
    });
    // 시연 중에 시드 협업과 남의 협업에 캡처와 이의가 달렸다.
    for (const collaborationId of [seeded.id, foreign.id]) {
      await prisma.viewEvidence.create({
        data: {
          collaborationId,
          filePath: `evidence/${noodle}/x.jpg`,
          statedViews: 100,
          submittedById: noodle,
        },
      });
      await prisma.settlementDispute.create({
        data: { collaborationId, raisedById: OTHER_OWNER, reason: '확인 요청' },
      });
    }

    await expect(run()).resolves.toBeUndefined();

    expect(
      await prisma.viewEvidence.count({
        where: { collaborationId: seeded.id },
      }),
    ).toBe(0);
    expect(
      await prisma.settlementDispute.count({
        where: { collaborationId: seeded.id },
      }),
    ).toBe(0);
    expect(
      await prisma.viewEvidence.count({
        where: { collaborationId: foreign.id },
      }),
    ).toBe(1);
    expect(
      await prisma.settlementDispute.count({
        where: { collaborationId: foreign.id },
      }),
    ).toBe(1);
  });

  it('resets rows made during a demo but leaves other accounts alone', async () => {
    await run();
    const seoyun = accountIds.get('010-0000-0003') as string;
    await prisma.creatorSeries.create({
      data: { creatorId: seoyun, name: '시연 시리즈', format: 'BLOG' },
    });
    const otherStore = await prisma.store.create({
      data: { ownerId: OTHER_OWNER },
    });
    await prisma.application.create({
      data: {
        storeId: otherStore.id,
        creatorId: OTHER_CREATOR,
        status: 'APPLIED',
      },
    });
    await prisma.creatorSeries.create({
      data: { creatorId: OTHER_CREATOR, name: '남의 시리즈', format: 'REELS' },
    });
    // 남의 가게의 오퍼에 붙은 협업과 장부.
    const otherOffer = await prisma.offer.create({
      data: {
        storeId: otherStore.id,
        creatorId: OTHER_CREATOR,
        status: 'ACCEPTED',
        turn: 'CREATOR',
        initiatedBy: 'STORE',
        expiresAt: new Date(),
        closedAt: new Date(),
      },
    });
    const otherCollaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'FUNDED',
        commissionerId: OTHER_OWNER,
        creatorId: OTHER_CREATOR,
        offerId: otherOffer.id,
        storeId: otherStore.id,
        terms: {},
        settlementMethod: 'PER_VIEW',
      },
    });
    await prisma.ledgerEntry.create({
      data: {
        collaborationId: otherCollaboration.id,
        batchId: OTHER_CREATOR,
        debitAccount: 'PG_IN',
        creditAccount: 'ESCROW',
        amount: 1000,
        reason: 'PAYMENT_ESCROW',
        idempotencyKey: 'other',
      },
    });

    await run();

    expect(
      await prisma.creatorSeries.count({ where: { creatorId: seoyun } }),
    ).toBe(3);
    expect(
      await prisma.application.count({ where: { storeId: otherStore.id } }),
    ).toBe(1);
    expect(
      await prisma.creatorSeries.count({ where: { creatorId: OTHER_CREATOR } }),
    ).toBe(1);
    expect(await prisma.collaboration.count()).toBe(4);
    expect(
      await prisma.ledgerEntry.count({
        where: { collaborationId: otherCollaboration.id },
      }),
    ).toBe(1);
  });

  it('clears the chat that the app opened on a seed offer without a collaboration', async () => {
    await run();
    const store = await prisma.store.findFirstOrThrow();
    // 시연 중 0001이 수락 전인 시드 오퍼의 대화를 열고 메시지를 하나 보낸 상태. 방은 협업 없이 오퍼만 가리킨다.
    const offer = await prisma.offer.findFirstOrThrow({
      where: { storeId: store.id, status: 'SENT' },
    });
    const room = await prisma.conversation.create({
      data: { offerId: offer.id, status: 'OPEN', lastSeq: 1 },
    });
    await prisma.conversationMember.createMany({
      data: [
        { conversationId: room.id, userId: store.ownerId },
        { conversationId: room.id, userId: offer.creatorId },
      ],
    });
    await prisma.message.create({
      data: {
        conversationId: room.id,
        seq: 1,
        kind: 'TEXT',
        text: '안녕하세요',
        senderId: store.ownerId,
      },
    });

    // 오퍼 대화방이 오퍼를 가리켜(RESTRICT) 오퍼를 지울 때 P2003으로 실패했다.
    await expect(run()).resolves.toBeUndefined();

    expect(await prisma.conversation.count({ where: { id: room.id } })).toBe(0);
    expect(
      await prisma.conversationMember.count({
        where: { conversationId: room.id },
      }),
    ).toBe(0);
    expect(
      await prisma.message.count({ where: { conversationId: room.id } }),
    ).toBe(0);
    expect(await prisma.offer.count()).toBe(7);
  });

  it('keeps collaborations and ledger lines that the seed did not make, even on mock creators', async () => {
    await run();
    const store = await prisma.store.findFirstOrThrow();
    const noodle = accountIds.get('010-0000-0006') as string;
    const otherStore = await prisma.store.create({
      data: { ownerId: OTHER_OWNER },
    });
    // 남의 가게(시험 계정)가 목업 크리에이터에게 보낸 오퍼에 붙은 협업, 0001이 시연 중 앱으로 만든 협업과 장부.
    const foreign = [
      { storeId: otherStore.id, commissionerId: OTHER_OWNER },
      { storeId: store.id, commissionerId: store.ownerId },
    ];
    const foreignCollaborationIds: string[] = [];
    for (const [i, f] of foreign.entries()) {
      const offer = await prisma.offer.create({
        data: {
          storeId: f.storeId,
          creatorId: noodle,
          status: 'ACCEPTED',
          turn: 'CREATOR',
          initiatedBy: 'STORE',
          expiresAt: new Date(),
          closedAt: new Date(),
        },
      });
      const collaboration = await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'SETTLED',
          commissionerId: f.commissionerId,
          creatorId: noodle,
          offerId: offer.id,
          storeId: f.storeId,
          terms: {},
          settlementMethod: 'PER_VIEW',
        },
      });
      await prisma.ledgerEntry.create({
        data: {
          collaborationId: collaboration.id,
          batchId: noodle,
          debitAccount: 'PG_IN',
          creditAccount: 'ESCROW',
          amount: 1000 + i,
          reason: 'PAYMENT_ESCROW',
          idempotencyKey: `foreign-${i}`,
        },
      });
      await prisma.payment.create({
        data: {
          collaborationId: collaboration.id,
          amountEscrow: 1000 + i,
          amountFee: 0,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          requestedAt: new Date(),
        },
      });
      foreignCollaborationIds.push(collaboration.id);
    }

    await run();

    // 시드 협업은 새로 만들어졌고(셋), 남의 협업 둘은 오퍼와 장부 줄, 결제와 함께 그대로다.
    expect(await prisma.collaboration.count()).toBe(5);
    expect(
      await prisma.collaboration.count({
        where: { id: { in: foreignCollaborationIds } },
      }),
    ).toBe(2);
    expect(
      await prisma.ledgerEntry.count({
        where: { collaborationId: { in: foreignCollaborationIds } },
      }),
    ).toBe(2);
    expect(
      await prisma.payment.count({
        where: { collaborationId: { in: foreignCollaborationIds } },
      }),
    ).toBe(2);
    // 면치기 일기의 오퍼: 남의 협업이 붙은 둘과 시드의 고정 현금 오퍼 하나.
    expect(await prisma.offer.count({ where: { creatorId: noodle } })).toBe(3);
    expect(await prisma.ledgerEntry.count()).toBe(6 + 2);
  });
  it('keeps an application that a kept offer with a foreign collaboration points to', async () => {
    await run();
    const store = await prisma.store.findFirstOrThrow();
    const noodle = accountIds.get('010-0000-0006') as string;
    // 끝난 지원(살아 있지 않아 새 지원과 부딪히지 않는다)이 남의 협업이 붙은 오퍼에 이어져 있다.
    const application = await prisma.application.create({
      data: { storeId: store.id, creatorId: noodle, status: 'CLOSED' },
    });
    const offer = await prisma.offer.create({
      data: {
        storeId: store.id,
        creatorId: noodle,
        applicationId: application.id,
        status: 'ACCEPTED',
        turn: 'CREATOR',
        initiatedBy: 'STORE',
        expiresAt: new Date(),
        closedAt: new Date(),
      },
    });
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'SETTLED',
        commissionerId: store.ownerId,
        creatorId: noodle,
        offerId: offer.id,
        storeId: store.id,
        terms: {},
        settlementMethod: 'PER_VIEW',
      },
    });

    await expect(run()).resolves.toBeUndefined();

    expect(
      await prisma.application.count({ where: { id: application.id } }),
    ).toBe(1);
    expect(
      (await prisma.offer.findUniqueOrThrow({ where: { id: offer.id } }))
        .applicationId,
    ).toBe(application.id);
    expect(
      await prisma.collaboration.count({ where: { id: collaboration.id } }),
    ).toBe(1);
  });

  it('does not recreate a mock applicant whose live application a kept offer points to', async () => {
    await run();
    const store = await prisma.store.findFirstOrThrow();
    // 시연 중 앱으로 맺은 협업이 붙은 오퍼가 살아 있는 지원(APPLIED)을 가리킨다. 시드는 이 지원을 지우지 않는다.
    const kept = await prisma.application.findFirstOrThrow({
      where: { storeId: store.id, status: 'APPLIED' },
      orderBy: { createdAt: 'asc' },
    });
    const offer = await prisma.offer.create({
      data: {
        storeId: store.id,
        creatorId: kept.creatorId,
        applicationId: kept.id,
        status: 'ACCEPTED',
        turn: 'CREATOR',
        initiatedBy: 'STORE',
        expiresAt: new Date(),
        closedAt: new Date(),
      },
    });
    await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'SETTLED',
        commissionerId: store.ownerId,
        creatorId: kept.creatorId,
        offerId: offer.id,
        storeId: store.id,
        terms: {},
        settlementMethod: 'PER_VIEW',
      },
    });

    // 남긴 지원과 같은 (가게, 크리에이터)의 목업 지원을 또 만들면 부분 유니크 인덱스에 걸렸다.
    await expect(run()).resolves.toBeUndefined();

    const sameCreator = await prisma.application.findMany({
      where: { storeId: store.id, creatorId: kept.creatorId },
    });
    expect(sameCreator.map((a) => a.id)).toEqual([kept.id]);
    expect(
      (await prisma.offer.findUniqueOrThrow({ where: { id: offer.id } }))
        .applicationId,
    ).toBe(kept.id);
    // 나머지 목업 지원자 4명은 그대로 새로 만들어진다.
    expect(await prisma.application.count()).toBe(5);
  });
});

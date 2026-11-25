import { createOffer } from '../helpers/create-offer';
import { prisma } from './setup-db';

const OWNER = '77777777-7777-4777-8777-777777777771';
const CREATOR = '77777777-7777-4777-8777-777777777772';
const DUE = new Date('2026-12-10T03:00:00.000Z');

let storeId: string;

beforeEach(async () => {
  await prisma.user.createMany({
    data: [
      { id: OWNER, role: 'STORE' },
      { id: CREATOR, role: 'CREATOR' },
    ],
  });
  storeId = (await prisma.store.create({ data: { ownerId: OWNER } })).id;
});

function collaboration() {
  return prisma.collaboration.create({
    data: {
      kind: 'STORE_OFFER',
      stage: 'COUNTING',
      commissionerId: OWNER,
      creatorId: CREATOR,
      terms: { format: 'REELS' },
      settlementMethod: 'PER_VIEW',
    },
  });
}

describe('offer_versions.delivery_due_date', () => {
  it('stores a null delivery due date for an old offer version', async () => {
    const offer = await createOffer(prisma, {
      storeId,
      creatorId: CREATOR,
      format: 'REELS',
      status: 'SENT',
      expiresAt: new Date('2026-12-08T00:00:00Z'),
    });
    const version = await prisma.offerVersion.findFirstOrThrow({
      where: { offerId: offer.id },
    });
    expect(version.deliveryDueDate).toBeNull();

    // 날짜만 저장한다(시각 없음): 한국 날짜로 적은 합의 납품일이 그대로 읽혀야 한다.
    const dated = await prisma.offerVersion.create({
      data: {
        offerId: offer.id,
        number: 2,
        authorParty: 'CREATOR',
        format: 'REELS',
        fixedCash: 0,
        usageRights: 'NONE',
        deliveryDueDate: new Date('2026-12-20T00:00:00.000Z'),
      },
    });
    expect(dated.deliveryDueDate?.toISOString().slice(0, 10)).toBe(
      '2026-12-20',
    );
  });
});

describe('delivery_confirmations', () => {
  it('allows one delivery confirmation per collaboration', async () => {
    const c = await collaboration();
    const row = await prisma.deliveryConfirmation.create({
      data: { collaborationId: c.id, confirmDueAt: DUE },
    });
    expect(row).toMatchObject({
      status: 'PENDING',
      confirmedAt: null,
      confirmedBy: null,
      disputeReason: null,
      disputeNote: null,
      disputedAt: null,
      deletedAt: null,
    });
    await expect(
      prisma.deliveryConfirmation.create({
        data: { collaborationId: c.id, confirmDueAt: DUE },
      }),
    ).rejects.toThrow();

    const other = await collaboration();
    await expect(
      prisma.deliveryConfirmation.create({
        data: { collaborationId: other.id, confirmDueAt: DUE },
      }),
    ).resolves.toBeDefined();
  });

  it('rejects a dispute note longer than 200 characters', async () => {
    const c = await collaboration();
    const ok = await prisma.deliveryConfirmation.create({
      data: {
        collaborationId: c.id,
        confirmDueAt: DUE,
        status: 'DISPUTED',
        disputeReason: 'OTHER',
        disputeNote: '가'.repeat(200),
        disputedAt: DUE,
      },
    });
    expect(ok.disputeNote).toHaveLength(200);

    const other = await collaboration();
    await expect(
      prisma.deliveryConfirmation.create({
        data: {
          collaborationId: other.id,
          confirmDueAt: DUE,
          status: 'DISPUTED',
          disputeReason: 'OTHER',
          disputeNote: '가'.repeat(201),
          disputedAt: DUE,
        },
      }),
    ).rejects.toThrow();
  });

  it('enables row level security on delivery_confirmations without policies', async () => {
    const rls = await prisma.$queryRaw<{ relrowsecurity: boolean }[]>`
      SELECT c.relrowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relname = 'delivery_confirmations'`;
    expect(rls).toEqual([{ relrowsecurity: true }]);

    const policies = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_policies
      WHERE schemaname = current_schema() AND tablename = 'delivery_confirmations'`;
    expect(Number(policies[0].n)).toBe(0);
  });
});

describe('notification_kind delivery values', () => {
  it('accepts the two delivery notification kinds', async () => {
    for (const kind of [
      'DELIVERY_CONFIRM_REQUESTED',
      'DELIVERY_CONFIRMED',
    ] as const) {
      const row = await prisma.notification.create({
        data: {
          userId: OWNER,
          role: 'STORE',
          kind,
          tab: 'COLLABORATION',
          params: {},
          targetKind: 'COLLABORATION',
        },
      });
      expect(row.kind).toBe(kind);
    }
  });
});

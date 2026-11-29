import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prisma } from '@prisma/client';
import { prisma } from './setup-db';

const BRAND = '77777777-7777-4777-8777-777777777771';
const CREATOR = '77777777-7777-4777-8777-777777777772';
const OWNER = '77777777-7777-4777-8777-777777777773';
// 브랜드였다가 이미 가게를 고른 계정. 브랜드 프로필 행이 남아 있다.
const FORMER_BRAND_STORE = '77777777-7777-4777-8777-777777777774';

// 같은 클라이언트로 트랜잭션 안팎의 시험을 함께 쓰려고 두 경우를 한 타입으로 받는다.
type Db = Prisma.TransactionClient;

// CHECK 위반은 Prisma가 코드 있는 오류로 바꾸지 않아, Postgres의 문장에 든 제약 이름으로 가린다.
// 오류 문장 안에서 따옴표가 \"로 이스케이프되어 있어 백슬래시는 있어도 없어도 맞게 한다.
function violatesCheck(name: string): RegExp {
  return new RegExp(`violates check constraint \\\\?"${name}\\\\?"`);
}

// 일부러 던져 트랜잭션을 되돌리는 표시. 이것만 삼키고 다른 오류(실패한 단언 포함)는 그대로 던진다.
class RollbackLiftedGuards extends Error {}

// 광고주 통합 가드(users_role_not_brand, collaborations_kind_store_only)가 생긴 뒤에는 BRAND 역할이나
// 살아 있는 브랜드 협업을 넣을 수 없다. 통합 마이그레이션 시험은 그런 행이 있어야 하므로, 한 트랜잭션에서
// 두 제약을 지우고 fn(행 만들기 → 마이그레이션 → 단언)을 돌린 뒤 일부러 던져 되돌린다. Postgres는 DDL도
// 트랜잭션으로 되돌리므로 제약이 다시 살아난다. ALTER TABLE이 두 표를 잠그므로 fn은 tx만 써야 하고,
// cora_test를 혼자 쓰는 동안에만 돈다.
async function withGuardsLifted<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
  let result: T | undefined;
  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          'ALTER TABLE users DROP CONSTRAINT users_role_not_brand',
        );
        await tx.$executeRawUnsafe(
          'ALTER TABLE collaborations DROP CONSTRAINT collaborations_kind_store_only',
        );
        result = await fn(tx);
        throw new RollbackLiftedGuards();
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof RollbackLiftedGuards)) throw error;
  }
  return result as T;
}

async function guardNames(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ conname: string }[]>`
    SELECT conname FROM pg_constraint
    WHERE conname IN ('users_role_not_brand', 'collaborations_kind_store_only')
      AND connamespace = current_schema()::regnamespace
    ORDER BY conname`;
  return rows.map((r) => r.conname);
}

// 마이그레이션 파일의 BEGIN/END 사이를 문장 단위로 나눠 cora_test에서 다시 돌린다.
// Prisma의 raw 실행은 한 번에 문장 하나만 받으므로 주석 줄을 빼고 `;`로 나눈다.
function retireBrandStatements(): string[] {
  const dir = join(__dirname, '../../prisma/migrations');
  const folder = readdirSync(dir).find((d) =>
    d.endsWith('_advertiser_merge_retire_brand'),
  );
  if (!folder) throw new Error('광고주 통합 마이그레이션이 없어요.');
  const sql = readFileSync(join(dir, folder, 'migration.sql'), 'utf8');
  const match =
    /-- BEGIN advertiser-merge-retire-brand\n([\s\S]*?)-- END advertiser-merge-retire-brand/.exec(
      sql,
    );
  if (!match) throw new Error('마이그레이션의 BEGIN/END 묶음을 찾지 못했어요.');
  return match[1]
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function runMigration(db: Db): Promise<void> {
  for (const statement of retireBrandStatements()) {
    await db.$executeRawUnsafe(statement);
  }
}

interface Fixture {
  campaignId: string;
  brandProfileId: string;
  brandCollaborationId: string;
  brandConversationId: string;
  matchId: string;
  termsVersionId: string;
  contractId: string;
  creatorCampaignDecisionId: string;
  brandCreatorDecisionId: string;
  brandRecommendationId: string;
  storeCollaborationId: string;
  storeConversationId: string;
  ownerDecisionId: string;
  creatorStoreDecisionId: string;
  creatorRecommendationId: string;
}

async function seed(db: Db): Promise<Fixture> {
  await db.user.createMany({
    data: [
      { id: BRAND, role: 'BRAND' },
      { id: CREATOR, role: 'CREATOR' },
      { id: OWNER, role: 'STORE' },
    ],
  });
  const brandProfile = await db.brandProfile.create({
    data: { userId: BRAND, name: '느린결', industry: 'ACCESSORY' },
  });
  const campaign = await db.campaign.create({
    data: {
      brandId: BRAND,
      status: 'ACTIVE',
      headline: '나만의 아침 루틴 속 작은 포인트',
      fee: 350000,
      budget: 1000000,
      productProvided: true,
      format: 'REELS',
      startFrom: new Date('2026-11-20'),
      trialDays: 'D7',
    },
  });
  const brandCollaboration = await db.collaboration.create({
    data: {
      kind: 'BRAND_CONTRACT',
      stage: 'CONTRACTED',
      commissionerId: BRAND,
      creatorId: CREATOR,
      campaignId: campaign.id,
      terms: {},
      settlementMethod: 'FIXED',
    },
  });
  const brandConversation = await db.conversation.create({
    data: { collaborationId: brandCollaboration.id, status: 'OPEN' },
  });
  const match = await db.match.create({
    data: {
      campaignId: campaign.id,
      creatorId: CREATOR,
      collaborationId: brandCollaboration.id,
      matchedAt: new Date('2026-11-21T00:00:00Z'),
    },
  });
  const termsVersion = await db.termsVersion.create({
    data: {
      collaborationId: brandCollaboration.id,
      version: 1,
      title: '나만의 아침 루틴 속 작은 포인트',
      fee: 350000,
      startDate: new Date('2026-11-20'),
      format: 'REELS',
      pieces: 1,
      productProvided: true,
      revisionScope: 'NONE',
      usageRights: 'NONE',
      payoutDays: 7,
    },
  });
  const contract = await db.contract.create({
    data: {
      collaborationId: brandCollaboration.id,
      status: 'CONCLUDED',
      termsVersion: 1,
      termsSnapshot: {},
      creatorConsentedAt: new Date('2026-11-22T00:00:00Z'),
      creatorConsentTexts: [],
      brandConsentTexts: [],
    },
  });
  const creatorCampaignDecision = await db.swipeDecision.create({
    data: {
      actorId: CREATOR,
      targetKind: 'CAMPAIGN',
      targetId: campaign.id,
      campaignId: campaign.id,
      decision: 'LIKE',
    },
  });
  const brandCreatorDecision = await db.swipeDecision.create({
    data: {
      actorId: BRAND,
      targetKind: 'CREATOR',
      targetId: CREATOR,
      campaignId: campaign.id,
      decision: 'LIKE',
    },
  });
  const brandRecommendation = await db.dailyRecommendation.create({
    data: {
      userId: BRAND,
      scope: 'BRAND',
      campaignId: campaign.id,
      day: new Date('2026-11-25'),
      items: [],
    },
  });

  // 같은 크리에이터의 가게 쪽 행. 이 줄들은 마이그레이션 뒤에도 그대로여야 한다.
  const store = await db.store.create({ data: { ownerId: OWNER } });
  const storeCollaboration = await db.collaboration.create({
    data: {
      kind: 'STORE_OFFER',
      stage: 'FUNDED',
      commissionerId: OWNER,
      creatorId: CREATOR,
      storeId: store.id,
      terms: {},
      settlementMethod: 'PER_VIEW',
    },
  });
  const storeConversation = await db.conversation.create({
    data: { collaborationId: storeCollaboration.id, status: 'OPEN' },
  });
  const ownerDecision = await db.swipeDecision.create({
    data: {
      actorId: OWNER,
      targetKind: 'CREATOR',
      targetId: CREATOR,
      decision: 'LIKE',
    },
  });
  const creatorStoreDecision = await db.swipeDecision.create({
    data: {
      actorId: CREATOR,
      targetKind: 'STORE',
      targetId: store.id,
      decision: 'LIKE',
    },
  });
  const creatorRecommendation = await db.dailyRecommendation.create({
    data: {
      userId: CREATOR,
      scope: 'CREATOR',
      day: new Date('2026-11-25'),
      items: [],
    },
  });

  return {
    campaignId: campaign.id,
    brandProfileId: brandProfile.id,
    brandCollaborationId: brandCollaboration.id,
    brandConversationId: brandConversation.id,
    matchId: match.id,
    termsVersionId: termsVersion.id,
    contractId: contract.id,
    creatorCampaignDecisionId: creatorCampaignDecision.id,
    brandCreatorDecisionId: brandCreatorDecision.id,
    brandRecommendationId: brandRecommendation.id,
    storeCollaborationId: storeCollaboration.id,
    storeConversationId: storeConversation.id,
    ownerDecisionId: ownerDecision.id,
    creatorStoreDecisionId: creatorStoreDecision.id,
    creatorRecommendationId: creatorRecommendation.id,
  };
}

// 브랜드 쪽 행의 deletedAt을 한 번에 읽는다.
async function brandDeletedAts(db: Db, f: Fixture) {
  return {
    brandProfile: (
      await db.brandProfile.findUniqueOrThrow({
        where: { id: f.brandProfileId },
      })
    ).deletedAt,
    campaign: (
      await db.campaign.findUniqueOrThrow({ where: { id: f.campaignId } })
    ).deletedAt,
    collaboration: (
      await db.collaboration.findUniqueOrThrow({
        where: { id: f.brandCollaborationId },
      })
    ).deletedAt,
    conversation: (
      await db.conversation.findUniqueOrThrow({
        where: { id: f.brandConversationId },
      })
    ).deletedAt,
    match: (await db.match.findUniqueOrThrow({ where: { id: f.matchId } }))
      .deletedAt,
    termsVersion: (
      await db.termsVersion.findUniqueOrThrow({
        where: { id: f.termsVersionId },
      })
    ).deletedAt,
    contract: (
      await db.contract.findUniqueOrThrow({ where: { id: f.contractId } })
    ).deletedAt,
    creatorCampaignDecision: (
      await db.swipeDecision.findUniqueOrThrow({
        where: { id: f.creatorCampaignDecisionId },
      })
    ).deletedAt,
    brandCreatorDecision: (
      await db.swipeDecision.findUniqueOrThrow({
        where: { id: f.brandCreatorDecisionId },
      })
    ).deletedAt,
    brandRecommendation: (
      await db.dailyRecommendation.findUniqueOrThrow({
        where: { id: f.brandRecommendationId },
      })
    ).deletedAt,
  };
}

async function storeRows(db: Db, f: Fixture) {
  return [
    await db.collaboration.findUniqueOrThrow({
      where: { id: f.storeCollaborationId },
    }),
    await db.conversation.findUniqueOrThrow({
      where: { id: f.storeConversationId },
    }),
    await db.swipeDecision.findUniqueOrThrow({
      where: { id: f.ownerDecisionId },
    }),
    await db.swipeDecision.findUniqueOrThrow({
      where: { id: f.creatorStoreDecisionId },
    }),
    await db.dailyRecommendation.findUniqueOrThrow({
      where: { id: f.creatorRecommendationId },
    }),
  ];
}

// 트랜잭션 안의 now()는 트랜잭션이 시작한 시각 하나라 두 번 돌려도 값이 같다. 첫 실행이 찍은 삭제 시각을
// 지난 시각으로 옮겨 두고 다시 돌려, 두 번째 실행이 이미 지운 행을 다시 찍지 않는지 본다.
async function backdateBrandRows(db: Db, f: Fixture, at: Date): Promise<void> {
  const data = { deletedAt: at };
  await db.brandProfile.update({ where: { id: f.brandProfileId }, data });
  await db.campaign.update({ where: { id: f.campaignId }, data });
  await db.collaboration.update({
    where: { id: f.brandCollaborationId },
    data,
  });
  await db.conversation.update({ where: { id: f.brandConversationId }, data });
  await db.match.update({ where: { id: f.matchId }, data });
  await db.termsVersion.update({ where: { id: f.termsVersionId }, data });
  await db.contract.update({ where: { id: f.contractId }, data });
  await db.swipeDecision.updateMany({
    where: {
      id: { in: [f.creatorCampaignDecisionId, f.brandCreatorDecisionId] },
    },
    data,
  });
  await db.dailyRecommendation.update({
    where: { id: f.brandRecommendationId },
    data,
  });
}

describe('advertiser merge retire brand migration', () => {
  it('still soft-deletes brand rows when the guards are lifted for the test', async () => {
    await withGuardsLifted(async (tx) => {
      const f = await seed(tx);
      // 캠페인 없이 옛 브랜드 계정이 내린 결정. 캠페인 조건으로는 잡히지 않아 계정 조건만 잡는다.
      const brandOnlyDecision = await tx.swipeDecision.create({
        data: {
          actorId: BRAND,
          targetKind: 'CREATOR',
          targetId: CREATOR,
          decision: 'PASS',
        },
      });

      await runMigration(tx);

      const deletedAts = await brandDeletedAts(tx, f);
      for (const [row, deletedAt] of Object.entries(deletedAts)) {
        expect({ row, deleted: deletedAt instanceof Date }).toEqual({
          row,
          deleted: true,
        });
      }
      const campaign = await tx.campaign.findUniqueOrThrow({
        where: { id: f.campaignId },
      });
      expect(campaign.status).toBe('CLOSED');
      const brand = await tx.user.findUniqueOrThrow({ where: { id: BRAND } });
      expect(brand.role).toBeNull();
      expect(await tx.user.count({ where: { role: 'BRAND' } })).toBe(0);
      // 첫 실행: 역할이 아직 BRAND라 role = 'BRAND' 조건이 잡는다.
      const firstRun = await tx.swipeDecision.findUniqueOrThrow({
        where: { id: brandOnlyDecision.id },
      });
      expect(firstRun.deletedAt).toBeInstanceOf(Date);

      // 두 번째 실행: 역할이 비었으므로 브랜드 프로필 + 역할 NULL 조건만 잡을 수 있다.
      await tx.swipeDecision.update({
        where: { id: brandOnlyDecision.id },
        data: { deletedAt: null },
      });
      await runMigration(tx);
      const secondRun = await tx.swipeDecision.findUniqueOrThrow({
        where: { id: brandOnlyDecision.id },
      });
      expect(secondRun.deletedAt).toBeInstanceOf(Date);
    });
    // 되돌린 뒤에는 두 가드가 다시 살아 있다.
    expect(await guardNames()).toEqual([
      'collaborations_kind_store_only',
      'users_role_not_brand',
    ]);
  });

  it('leaves store offer collaborations, store decisions and creator recommendations untouched', async () => {
    await withGuardsLifted(async (tx) => {
      const f = await seed(tx);
      const before = await storeRows(tx, f);

      await runMigration(tx);

      const after = await storeRows(tx, f);
      for (const row of after) expect(row.deletedAt).toBeNull();
      expect(after.map((r) => r.updatedAt)).toEqual(
        before.map((r) => r.updatedAt),
      );
      expect(after).toEqual(before);
      const creator = await tx.user.findUniqueOrThrow({
        where: { id: CREATOR },
      });
      expect(creator.role).toBe('CREATOR');
    });
  });

  it('keeps the decisions of a former brand account that already chose STORE', async () => {
    await prisma.user.createMany({
      data: [
        { id: FORMER_BRAND_STORE, role: 'STORE' },
        { id: CREATOR, role: 'CREATOR' },
      ],
    });
    await prisma.brandProfile.create({
      data: {
        userId: FORMER_BRAND_STORE,
        name: '모아 스튜디오',
        industry: 'LIVING',
      },
    });
    const decision = await prisma.swipeDecision.create({
      data: {
        actorId: FORMER_BRAND_STORE,
        targetKind: 'CREATOR',
        targetId: CREATOR,
        decision: 'LIKE',
      },
    });

    await runMigration(prisma);

    const after = await prisma.swipeDecision.findUniqueOrThrow({
      where: { id: decision.id },
    });
    expect(after.deletedAt).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: FORMER_BRAND_STORE },
    });
    expect(user.role).toBe('STORE');
  });

  it('keeps the first deletion time when run twice', async () => {
    await withGuardsLifted(async (tx) => {
      const f = await seed(tx);

      await runMigration(tx);
      const earlier = new Date('2026-11-01T00:00:00Z');
      await backdateBrandRows(tx, f, earlier);
      await runMigration(tx);

      const deletedAts = await brandDeletedAts(tx, f);
      for (const [row, deletedAt] of Object.entries(deletedAts)) {
        expect({ row, deletedAt }).toEqual({ row, deletedAt: earlier });
      }
    });
  });

  it('does not touch ledger, payment, payout, refund, notification or keep rows', async () => {
    await withGuardsLifted(async (tx) => {
      const f = await seed(tx);
      const collaborationId = f.brandCollaborationId;
      await tx.payment.create({
        data: {
          collaborationId,
          amountEscrow: 350000,
          amountFee: 35000,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          requestedAt: new Date('2026-11-22T00:00:00Z'),
        },
      });
      await tx.ledgerEntry.create({
        data: {
          collaborationId,
          batchId: '77777777-7777-4777-8777-777777777779',
          debitAccount: 'PG_IN',
          creditAccount: 'ESCROW',
          amount: 350000,
          reason: 'PAYMENT',
          idempotencyKey: 'payment:advertiser-merge',
        },
      });
      await tx.payout.create({
        data: {
          collaborationId,
          amount: 300000,
          idempotencyKey: 'payout:advertiser-merge',
          scheduledFor: new Date('2026-12-02T01:00:00Z'),
        },
      });
      await tx.refund.create({
        data: {
          collaborationId,
          amount: 50000,
          idempotencyKey: 'refund:advertiser-merge',
        },
      });
      await tx.notification.create({
        data: {
          userId: BRAND,
          role: 'BRAND',
          kind: 'PAYMENT_FUNDED',
          tab: null,
          params: {},
          targetKind: 'COLLABORATION',
          targetId: collaborationId,
        },
      });
      await tx.keepEntry.create({
        data: {
          ownerId: CREATOR,
          counterpartId: BRAND,
          collaborationId,
          kind: 'COMPLETED',
          endedAt: new Date('2026-11-24T00:00:00Z'),
        },
      });
      const snapshot = async () =>
        JSON.stringify([
          await tx.payment.findMany(),
          await tx.ledgerEntry.findMany(),
          await tx.payout.findMany(),
          await tx.refund.findMany(),
          await tx.notification.findMany(),
          await tx.keepEntry.findMany(),
        ]);
      const before = await snapshot();

      await runMigration(tx);

      expect(await snapshot()).toBe(before);
    });
  });
});

// 설계 6.1.1 4번(M7): enum에 BRAND·BRAND_CONTRACT가 남는 동안 옛 값이 다시 생기지 않게 DB가 막는다.
describe('advertiser merge guards', () => {
  it('rejects a user with the BRAND role', async () => {
    await expect(
      prisma.user.create({ data: { id: BRAND, role: 'BRAND' } }),
    ).rejects.toThrow(violatesCheck('users_role_not_brand'));
    // 이미 있는 계정을 BRAND로 바꾸는 길도 막힌다. 다른 역할과 빈 역할은 그대로 된다.
    await prisma.user.createMany({
      data: [
        { id: BRAND },
        { id: CREATOR, role: 'CREATOR' },
        { id: OWNER, role: 'STORE' },
      ],
    });
    await expect(
      prisma.user.update({ where: { id: BRAND }, data: { role: 'BRAND' } }),
    ).rejects.toThrow(violatesCheck('users_role_not_brand'));
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: BRAND } })).role,
    ).toBeNull();
  });

  it('rejects a live brand contract collaboration', async () => {
    await prisma.user.createMany({
      data: [{ id: BRAND }, { id: CREATOR, role: 'CREATOR' }],
    });
    const brandContract = {
      kind: 'BRAND_CONTRACT' as const,
      stage: 'CONTRACTED' as const,
      commissionerId: BRAND,
      creatorId: CREATOR,
      terms: {},
      settlementMethod: 'FIXED' as const,
    };
    await expect(
      prisma.collaboration.create({ data: brandContract }),
    ).rejects.toThrow(violatesCheck('collaborations_kind_store_only'));
    // 소프트 삭제된 옛 브랜드 협업을 되살리는 길도 막힌다.
    const retired = await prisma.collaboration.create({
      data: { ...brandContract, deletedAt: new Date() },
    });
    await expect(
      prisma.collaboration.update({
        where: { id: retired.id },
        data: { deletedAt: null },
      }),
    ).rejects.toThrow(violatesCheck('collaborations_kind_store_only'));
    expect(
      await prisma.collaboration.count({ where: { deletedAt: null } }),
    ).toBe(0);
  });

  it('accepts a soft-deleted brand contract collaboration', async () => {
    await prisma.user.createMany({
      data: [
        { id: BRAND },
        { id: CREATOR, role: 'CREATOR' },
        { id: OWNER, role: 'STORE' },
      ],
    });
    const retired = await prisma.collaboration.create({
      data: {
        kind: 'BRAND_CONTRACT',
        stage: 'CONTRACTED',
        commissionerId: BRAND,
        creatorId: CREATOR,
        terms: {},
        settlementMethod: 'FIXED',
        deletedAt: new Date('2026-11-27T00:00:00Z'),
      },
    });
    expect(retired.deletedAt).toEqual(new Date('2026-11-27T00:00:00Z'));
    // 가게 협업은 살아 있든 지워졌든 가드와 상관이 없다.
    const store = await prisma.store.create({ data: { ownerId: OWNER } });
    await expect(
      prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'FUNDED',
          commissionerId: OWNER,
          creatorId: CREATOR,
          storeId: store.id,
          terms: {},
          settlementMethod: 'PER_VIEW',
        },
      }),
    ).resolves.toMatchObject({ kind: 'STORE_OFFER', deletedAt: null });
  });
});

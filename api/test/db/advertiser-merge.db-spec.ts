import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prisma } from './setup-db';

const BRAND = '77777777-7777-4777-8777-777777777771';
const CREATOR = '77777777-7777-4777-8777-777777777772';
const OWNER = '77777777-7777-4777-8777-777777777773';
// 브랜드였다가 이미 가게를 고른 계정. 브랜드 프로필 행이 남아 있다.
const FORMER_BRAND_STORE = '77777777-7777-4777-8777-777777777774';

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

async function runMigration(): Promise<void> {
  for (const statement of retireBrandStatements()) {
    await prisma.$executeRawUnsafe(statement);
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

async function seed(): Promise<Fixture> {
  await prisma.user.createMany({
    data: [
      { id: BRAND, role: 'BRAND' },
      { id: CREATOR, role: 'CREATOR' },
      { id: OWNER, role: 'STORE' },
    ],
  });
  const brandProfile = await prisma.brandProfile.create({
    data: { userId: BRAND, name: '느린결', industry: 'ACCESSORY' },
  });
  const campaign = await prisma.campaign.create({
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
  const brandCollaboration = await prisma.collaboration.create({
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
  const brandConversation = await prisma.conversation.create({
    data: { collaborationId: brandCollaboration.id, status: 'OPEN' },
  });
  const match = await prisma.match.create({
    data: {
      campaignId: campaign.id,
      creatorId: CREATOR,
      collaborationId: brandCollaboration.id,
      matchedAt: new Date('2026-11-21T00:00:00Z'),
    },
  });
  const termsVersion = await prisma.termsVersion.create({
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
  const contract = await prisma.contract.create({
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
  const creatorCampaignDecision = await prisma.swipeDecision.create({
    data: {
      actorId: CREATOR,
      targetKind: 'CAMPAIGN',
      targetId: campaign.id,
      campaignId: campaign.id,
      decision: 'LIKE',
    },
  });
  const brandCreatorDecision = await prisma.swipeDecision.create({
    data: {
      actorId: BRAND,
      targetKind: 'CREATOR',
      targetId: CREATOR,
      campaignId: campaign.id,
      decision: 'LIKE',
    },
  });
  const brandRecommendation = await prisma.dailyRecommendation.create({
    data: {
      userId: BRAND,
      scope: 'BRAND',
      campaignId: campaign.id,
      day: new Date('2026-11-25'),
      items: [],
    },
  });

  // 같은 크리에이터의 가게 쪽 행. 이 줄들은 마이그레이션 뒤에도 그대로여야 한다.
  const store = await prisma.store.create({ data: { ownerId: OWNER } });
  const storeCollaboration = await prisma.collaboration.create({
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
  const storeConversation = await prisma.conversation.create({
    data: { collaborationId: storeCollaboration.id, status: 'OPEN' },
  });
  const ownerDecision = await prisma.swipeDecision.create({
    data: {
      actorId: OWNER,
      targetKind: 'CREATOR',
      targetId: CREATOR,
      decision: 'LIKE',
    },
  });
  const creatorStoreDecision = await prisma.swipeDecision.create({
    data: {
      actorId: CREATOR,
      targetKind: 'STORE',
      targetId: store.id,
      decision: 'LIKE',
    },
  });
  const creatorRecommendation = await prisma.dailyRecommendation.create({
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
async function brandDeletedAts(f: Fixture) {
  return {
    brandProfile: (
      await prisma.brandProfile.findUniqueOrThrow({
        where: { id: f.brandProfileId },
      })
    ).deletedAt,
    campaign: (
      await prisma.campaign.findUniqueOrThrow({ where: { id: f.campaignId } })
    ).deletedAt,
    collaboration: (
      await prisma.collaboration.findUniqueOrThrow({
        where: { id: f.brandCollaborationId },
      })
    ).deletedAt,
    conversation: (
      await prisma.conversation.findUniqueOrThrow({
        where: { id: f.brandConversationId },
      })
    ).deletedAt,
    match: (await prisma.match.findUniqueOrThrow({ where: { id: f.matchId } }))
      .deletedAt,
    termsVersion: (
      await prisma.termsVersion.findUniqueOrThrow({
        where: { id: f.termsVersionId },
      })
    ).deletedAt,
    contract: (
      await prisma.contract.findUniqueOrThrow({ where: { id: f.contractId } })
    ).deletedAt,
    creatorCampaignDecision: (
      await prisma.swipeDecision.findUniqueOrThrow({
        where: { id: f.creatorCampaignDecisionId },
      })
    ).deletedAt,
    brandCreatorDecision: (
      await prisma.swipeDecision.findUniqueOrThrow({
        where: { id: f.brandCreatorDecisionId },
      })
    ).deletedAt,
    brandRecommendation: (
      await prisma.dailyRecommendation.findUniqueOrThrow({
        where: { id: f.brandRecommendationId },
      })
    ).deletedAt,
  };
}

async function storeRows(f: Fixture) {
  return [
    await prisma.collaboration.findUniqueOrThrow({
      where: { id: f.storeCollaborationId },
    }),
    await prisma.conversation.findUniqueOrThrow({
      where: { id: f.storeConversationId },
    }),
    await prisma.swipeDecision.findUniqueOrThrow({
      where: { id: f.ownerDecisionId },
    }),
    await prisma.swipeDecision.findUniqueOrThrow({
      where: { id: f.creatorStoreDecisionId },
    }),
    await prisma.dailyRecommendation.findUniqueOrThrow({
      where: { id: f.creatorRecommendationId },
    }),
  ];
}

describe('advertiser merge retire brand migration', () => {
  it('soft-deletes every brand row and empties the brand role', async () => {
    const f = await seed();

    await runMigration();

    const deletedAts = await brandDeletedAts(f);
    for (const [row, deletedAt] of Object.entries(deletedAts)) {
      expect({ row, deleted: deletedAt instanceof Date }).toEqual({
        row,
        deleted: true,
      });
    }
    const campaign = await prisma.campaign.findUniqueOrThrow({
      where: { id: f.campaignId },
    });
    expect(campaign.status).toBe('CLOSED');
    const brand = await prisma.user.findUniqueOrThrow({ where: { id: BRAND } });
    expect(brand.role).toBeNull();
    expect(await prisma.user.count({ where: { role: 'BRAND' } })).toBe(0);
  });

  it('leaves store offer collaborations, store decisions and creator recommendations untouched', async () => {
    const f = await seed();
    const before = await storeRows(f);

    await runMigration();

    const after = await storeRows(f);
    for (const row of after) expect(row.deletedAt).toBeNull();
    expect(after.map((r) => r.updatedAt)).toEqual(
      before.map((r) => r.updatedAt),
    );
    expect(after).toEqual(before);
    const creator = await prisma.user.findUniqueOrThrow({
      where: { id: CREATOR },
    });
    expect(creator.role).toBe('CREATOR');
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

    await runMigration();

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
    const f = await seed();

    await runMigration();
    const first = await brandDeletedAts(f);
    // 두 번째 실행의 now()가 첫 값과 확실히 다르도록 잠깐 기다린다.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await runMigration();

    expect(await brandDeletedAts(f)).toEqual(first);
  });

  it('does not touch ledger, payment, payout, refund, notification or keep rows', async () => {
    const f = await seed();
    const collaborationId = f.brandCollaborationId;
    await prisma.payment.create({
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
    await prisma.ledgerEntry.create({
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
    await prisma.payout.create({
      data: {
        collaborationId,
        amount: 300000,
        idempotencyKey: 'payout:advertiser-merge',
        scheduledFor: new Date('2026-12-02T01:00:00Z'),
      },
    });
    await prisma.refund.create({
      data: {
        collaborationId,
        amount: 50000,
        idempotencyKey: 'refund:advertiser-merge',
      },
    });
    await prisma.notification.create({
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
    await prisma.keepEntry.create({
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
        await prisma.payment.findMany(),
        await prisma.ledgerEntry.findMany(),
        await prisma.payout.findMany(),
        await prisma.refund.findMany(),
        await prisma.notification.findMany(),
        await prisma.keepEntry.findMany(),
      ]);
    const before = await snapshot();

    await runMigration();

    expect(await snapshot()).toBe(before);
  });
});

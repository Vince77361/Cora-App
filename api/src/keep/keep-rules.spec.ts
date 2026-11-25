import { CollaborationStage, DropReason } from '@prisma/client';
import {
  EndedCollaboration,
  keepEntriesFor,
  keepTabOf,
  newProposalFor,
  nextStepFor,
} from './keep-rules';

const STORE_USER = 'u-store';
const BRAND_USER = 'u-brand';
const CREATOR = 'u-creator';

function ended(over: Partial<EndedCollaboration>): EndedCollaboration {
  return {
    kind: 'BRAND_CONTRACT',
    stage: 'SETTLED',
    fundedAt: null,
    commissionerId: BRAND_USER,
    creatorId: CREATOR,
    dropReason: null,
    droppedById: null,
    stageBeforeHalt: null,
    deliveryStatus: null,
    ...over,
  };
}

describe('keepEntriesFor', () => {
  it('creates completed entries for both sides of a settled collaboration', () => {
    for (const kind of ['STORE_OFFER', 'BRAND_CONTRACT'] as const) {
      const entries = keepEntriesFor(
        ended({
          kind,
          stage: 'SETTLED',
          commissionerId: kind === 'STORE_OFFER' ? STORE_USER : BRAND_USER,
        }),
      );
      const owner = kind === 'STORE_OFFER' ? STORE_USER : BRAND_USER;
      expect(entries).toEqual([
        {
          ownerId: owner,
          counterpartId: CREATOR,
          kind: 'COMPLETED',
          dropReason: null,
        },
        {
          ownerId: CREATOR,
          counterpartId: owner,
          kind: 'COMPLETED',
          dropReason: null,
        },
      ]);
    }
  });

  it('shows the drop reason to the dropper and ENDED_BY_OTHER to the other side', () => {
    for (const reason of [
      'SCHEDULE',
      'BUDGET',
      'DIRECTION',
      'OTHER',
    ] as const) {
      // 브랜드가 그만둔 경우.
      expect(
        keepEntriesFor(
          ended({
            stage: 'DROPPED',
            dropReason: reason,
            droppedById: BRAND_USER,
            stageBeforeHalt: 'NEGOTIATING',
          }),
        ),
      ).toEqual([
        {
          ownerId: BRAND_USER,
          counterpartId: CREATOR,
          kind: 'DROPPED',
          dropReason: reason,
        },
        {
          ownerId: CREATOR,
          counterpartId: BRAND_USER,
          kind: 'DROPPED',
          dropReason: 'ENDED_BY_OTHER',
        },
      ]);
    }
    // 크리에이터가 그만둔 경우: 사유는 크리에이터의 줄에만 있다.
    const byCreator = keepEntriesFor(
      ended({
        stage: 'DROPPED',
        dropReason: 'BUDGET',
        droppedById: CREATOR,
        stageBeforeHalt: 'AGREED',
      }),
    );
    expect(byCreator.find((e) => e.ownerId === CREATOR)?.dropReason).toBe(
      'BUDGET',
    );
    expect(byCreator.find((e) => e.ownerId === BRAND_USER)?.dropReason).toBe(
      'ENDED_BY_OTHER',
    );
  });

  it('creates nothing for a declined request, a block or a drop from INQUIRY', () => {
    const declined: DropReason[] = ['REQUEST_DECLINED', 'BLOCKED'];
    for (const reason of declined) {
      expect(
        keepEntriesFor(
          ended({ stage: 'DROPPED', dropReason: reason, droppedById: CREATOR }),
        ),
      ).toEqual([]);
    }
    expect(
      keepEntriesFor(
        ended({
          stage: 'DROPPED',
          dropReason: 'SCHEDULE',
          droppedById: BRAND_USER,
          stageBeforeHalt: 'INQUIRY',
        }),
      ),
    ).toEqual([]);
  });

  it('creates nothing when a drop has no chosen reason or an unknown dropper', () => {
    expect(
      keepEntriesFor(
        ended({
          stage: 'DROPPED',
          dropReason: null,
          droppedById: BRAND_USER,
          stageBeforeHalt: 'MATCHED',
        }),
      ),
    ).toEqual([]);
    expect(
      keepEntriesFor(
        ended({
          stage: 'DROPPED',
          dropReason: 'SCHEDULE',
          droppedById: 'someone-else',
          stageBeforeHalt: 'MATCHED',
        }),
      ),
    ).toEqual([]);
  });

  it('creates nothing for a store cancel before funding', () => {
    expect(
      keepEntriesFor(
        ended({
          kind: 'STORE_OFFER',
          stage: 'CANCELLED',
          commissionerId: STORE_USER,
          fundedAt: null,
        }),
      ),
    ).toEqual([]);
  });

  it('maps store cancel after funding and refund to the two common reasons', () => {
    const base = { kind: 'STORE_OFFER' as const, commissionerId: STORE_USER };
    const cancelled = keepEntriesFor(
      ended({ ...base, stage: 'CANCELLED', fundedAt: new Date('2026-12-01') }),
    );
    expect(cancelled.map((e) => [e.ownerId, e.kind, e.dropReason])).toEqual([
      [STORE_USER, 'DROPPED', 'CANCELLED_IN_PROGRESS'],
      [CREATOR, 'DROPPED', 'CANCELLED_IN_PROGRESS'],
    ]);
    const refunded = keepEntriesFor(
      ended({ ...base, stage: 'REFUNDED', fundedAt: new Date('2026-12-01') }),
    );
    expect(refunded.map((e) => [e.ownerId, e.kind, e.dropReason])).toEqual([
      [STORE_USER, 'DROPPED', 'MISSED_DEADLINE'],
      [CREATOR, 'DROPPED', 'MISSED_DEADLINE'],
    ]);
  });

  it('keeps MISSED_DEADLINE for an unsubmitted refund', () => {
    // 납품 확인 행이 없거나(링크를 올리지 못한 협업) 이의가 아닌 상태면 지금처럼 기한을 놓친 환급이다.
    const base = {
      kind: 'STORE_OFFER' as const,
      commissionerId: STORE_USER,
      stage: 'REFUNDED' as const,
      fundedAt: new Date('2026-12-01'),
    };
    for (const deliveryStatus of [null, 'PENDING', 'CONFIRMED'] as const) {
      const entries = keepEntriesFor(ended({ ...base, deliveryStatus }));
      expect(entries.map((e) => e.dropReason)).toEqual([
        'MISSED_DEADLINE',
        'MISSED_DEADLINE',
      ]);
    }
  });

  it('maps a store refund after a delivery dispute to HALTED_REFUND', () => {
    // 납품 불인정은 기한을 지킨 협업이다. 판단 재료는 확인 행의 DISPUTED 하나(R19)이고 협업의 멈춤 사유는 쓰지 않는다.
    const entries = keepEntriesFor(
      ended({
        kind: 'STORE_OFFER',
        commissionerId: STORE_USER,
        stage: 'REFUNDED',
        fundedAt: new Date('2026-12-01'),
        deliveryStatus: 'DISPUTED',
      }),
    );
    expect(entries.map((e) => [e.ownerId, e.kind, e.dropReason])).toEqual([
      [STORE_USER, 'DROPPED', 'HALTED_REFUND'],
      [CREATOR, 'DROPPED', 'HALTED_REFUND'],
    ]);
  });

  it('maps a brand refund to HALTED_REFUND for both sides', () => {
    const entries = keepEntriesFor(
      ended({ stage: 'REFUNDED', stageBeforeHalt: 'APPROVED' }),
    );
    expect(entries.map((e) => [e.ownerId, e.kind, e.dropReason])).toEqual([
      [BRAND_USER, 'DROPPED', 'HALTED_REFUND'],
      [CREATOR, 'DROPPED', 'HALTED_REFUND'],
    ]);
  });

  it('creates nothing for a dropped store collaboration or a cancelled brand collaboration', () => {
    // 규칙에 없는 조합은 줄을 만들지 않는다(공통 모델 12장은 이 경우를 말하지 않는다).
    expect(
      keepEntriesFor(
        ended({
          kind: 'STORE_OFFER',
          stage: 'DROPPED',
          commissionerId: STORE_USER,
          dropReason: 'SCHEDULE',
          droppedById: STORE_USER,
        }),
      ),
    ).toEqual([]);
    expect(
      keepEntriesFor(
        ended({
          kind: 'BRAND_CONTRACT',
          stage: 'CANCELLED',
          fundedAt: new Date('2026-12-01'),
          dropReason: 'SCHEDULE',
          droppedById: CREATOR,
        }),
      ),
    ).toEqual([]);
  });

  it('creates nothing for stages that are not an end', () => {
    const stages: CollaborationStage[] = [
      'FUNDED',
      'COUNTING',
      'GUIDED',
      'HALTED',
    ];
    for (const stage of stages) {
      expect(keepEntriesFor(ended({ stage }))).toEqual([]);
    }
  });
});

describe('keepTabOf', () => {
  it('keeps a just-this-once completion out of the all tab', () => {
    expect(keepTabOf({ kind: 'COMPLETED', wantAgain: false })).toEqual([
      'COMPLETED',
    ]);
  });

  it('shows a completion in all and completed unless the owner said no', () => {
    expect(keepTabOf({ kind: 'COMPLETED', wantAgain: true })).toEqual([
      'ALL',
      'COMPLETED',
    ]);
    expect(keepTabOf({ kind: 'COMPLETED', wantAgain: null })).toEqual([
      'ALL',
      'COMPLETED',
    ]);
  });

  it('shows a dropped line in all and dropped', () => {
    expect(keepTabOf({ kind: 'DROPPED', wantAgain: null })).toEqual([
      'ALL',
      'DROPPED',
    ]);
    expect(keepTabOf({ kind: 'DROPPED', wantAgain: false })).toEqual([
      'ALL',
      'DROPPED',
    ]);
  });
});

type Input = Parameters<typeof nextStepFor>[0];

function input(over: Partial<Input>): Input {
  return {
    ownerRole: 'STORE',
    counterpartKind: 'CREATOR',
    counterpartId: CREATOR,
    myActiveCampaignId: null,
    theirActiveCampaignId: null,
    entryCampaignId: null,
    theirPublishedStoreId: null,
    visible: true,
    hasOpenRelation: false,
    ...over,
  };
}

describe('nextStepFor', () => {
  it('offers the next step by role and hides it for the same campaign', () => {
    expect(nextStepFor(input({ ownerRole: 'STORE' }))).toEqual({
      kind: 'SEND_OFFER',
      targetId: CREATOR,
    });
    expect(
      nextStepFor(
        input({
          ownerRole: 'BRAND',
          myActiveCampaignId: 'c-new',
          entryCampaignId: 'c-old',
        }),
      ),
    ).toEqual({ kind: 'LIKE_CREATOR', targetId: CREATOR });
    // 이 줄의 캠페인과 같으면 다시 보낼 것이 없다.
    expect(
      nextStepFor(
        input({
          ownerRole: 'BRAND',
          myActiveCampaignId: 'c-old',
          entryCampaignId: 'c-old',
        }),
      ),
    ).toBeNull();
    // 진행 중 캠페인이 없는 브랜드.
    expect(nextStepFor(input({ ownerRole: 'BRAND' }))).toBeNull();
    expect(
      nextStepFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'STORE',
          counterpartId: 'u-owner',
          theirPublishedStoreId: 'store-1',
        }),
      ),
    ).toEqual({ kind: 'APPLY_STORE', targetId: 'store-1' });
    expect(
      nextStepFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'BRAND',
          counterpartId: BRAND_USER,
          theirActiveCampaignId: 'c-new',
          entryCampaignId: 'c-old',
        }),
      ),
    ).toEqual({ kind: 'LIKE_CAMPAIGN', targetId: 'c-new' });
    expect(
      nextStepFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'BRAND',
          counterpartId: BRAND_USER,
          theirActiveCampaignId: 'c-old',
          entryCampaignId: 'c-old',
        }),
      ),
    ).toBeNull();
  });

  it('gives nothing to a creator when the store is not published', () => {
    expect(
      nextStepFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'STORE',
          counterpartId: 'u-owner',
          theirPublishedStoreId: null,
        }),
      ),
    ).toBeNull();
  });

  it('gives nothing when blocked or when an offer or collaboration is still open', () => {
    expect(nextStepFor(input({ visible: false }))).toBeNull();
    expect(nextStepFor(input({ hasOpenRelation: true }))).toBeNull();
  });

  it('gives nothing when the role and the counterpart do not fit', () => {
    expect(
      nextStepFor(input({ ownerRole: 'STORE', counterpartKind: 'BRAND' })),
    ).toBeNull();
    expect(
      nextStepFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'CREATOR',
          theirPublishedStoreId: 'store-1',
        }),
      ),
    ).toBeNull();
  });
});

describe('newProposalFor', () => {
  it('opens F1 for an owner or a brand toward a creator', () => {
    expect(newProposalFor(input({ ownerRole: 'STORE' }))).toEqual({
      screen: 'F1',
      recipientKind: 'CREATOR',
      recipientId: CREATOR,
      campaignId: null,
    });
    expect(
      newProposalFor(
        input({
          ownerRole: 'BRAND',
          myActiveCampaignId: 'c-new',
          entryCampaignId: 'c-old',
        }),
      ),
    ).toEqual({
      screen: 'F1',
      recipientKind: 'CREATOR',
      recipientId: CREATOR,
      campaignId: 'c-new',
    });
  });

  it('sends a creator toward a brand to the keep list instead of F1', () => {
    expect(
      newProposalFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'BRAND',
          counterpartId: BRAND_USER,
          theirActiveCampaignId: 'c-new',
          entryCampaignId: 'c-old',
        }),
      ),
    ).toEqual({
      screen: 'KEEP',
      recipientKind: 'BRAND',
      recipientId: BRAND_USER,
      campaignId: 'c-new',
    });
  });

  it('opens F6 for a creator toward a published store', () => {
    expect(
      newProposalFor(
        input({
          ownerRole: 'CREATOR',
          counterpartKind: 'STORE',
          counterpartId: 'u-owner',
          theirPublishedStoreId: 'store-1',
        }),
      ),
    ).toEqual({
      screen: 'F6',
      recipientKind: 'STORE',
      recipientId: 'store-1',
      campaignId: null,
    });
  });

  it('gives no new proposal target when the next step is unavailable', () => {
    expect(newProposalFor(input({ visible: false }))).toBeNull();
    expect(newProposalFor(input({ hasOpenRelation: true }))).toBeNull();
    expect(newProposalFor(input({ ownerRole: 'BRAND' }))).toBeNull();
  });
});

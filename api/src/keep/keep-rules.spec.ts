import { CollaborationStage } from '@prisma/client';
import { KEEP_COUNTERPART_KINDS } from './dto/keep-entry.model';
import {
  KEEP_NEXT_ACTION_KINDS,
  NEW_PROPOSAL_RECIPIENT_KINDS,
  NEW_PROPOSAL_SCREENS,
} from './dto/next-step.model';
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
    kind: 'STORE_OFFER',
    stage: 'SETTLED',
    fundedAt: null,
    commissionerId: STORE_USER,
    creatorId: CREATOR,
    deliveryStatus: null,
    ...over,
  };
}

describe('keepEntriesFor', () => {
  it('creates completed entries for both sides of a settled collaboration', () => {
    expect(keepEntriesFor(ended({ stage: 'SETTLED' }))).toEqual([
      {
        ownerId: STORE_USER,
        counterpartId: CREATOR,
        kind: 'COMPLETED',
        dropReason: null,
      },
      {
        ownerId: CREATOR,
        counterpartId: STORE_USER,
        kind: 'COMPLETED',
        dropReason: null,
      },
    ]);
  });

  it('creates nothing for a brand contract in any end stage', () => {
    // 브랜드 계약은 광고주 통합으로 없어졌다. 소프트 삭제된 옛 행이 어떤 끝 단계여도 보관함 줄을 만들지 않는다.
    for (const stage of [
      'SETTLED',
      'REFUNDED',
      'DROPPED',
      'CANCELLED',
    ] as const) {
      expect(
        keepEntriesFor(
          ended({
            kind: 'BRAND_CONTRACT',
            stage,
            commissionerId: BRAND_USER,
            fundedAt: new Date('2026-12-01'),
          }),
        ),
      ).toEqual([]);
    }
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

  it('creates nothing for a dropped store collaboration', () => {
    // 규칙에 없는 조합은 줄을 만들지 않는다(공통 모델 12장은 이 경우를 말하지 않는다).
    expect(
      keepEntriesFor(
        ended({
          kind: 'STORE_OFFER',
          stage: 'DROPPED',
          commissionerId: STORE_USER,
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
    theirPublishedStoreId: null,
    visible: true,
    hasOpenRelation: false,
    ...over,
  };
}

describe('nextStepFor', () => {
  it('offers the next step by role', () => {
    expect(nextStepFor(input({ ownerRole: 'STORE' }))).toEqual({
      kind: 'SEND_OFFER',
      targetId: CREATOR,
    });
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
      nextStepFor(input({ ownerRole: 'STORE', counterpartKind: 'STORE' })),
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

describe('next steps without campaigns', () => {
  it('never offers the like-campaign next step', () => {
    // 광고주 통합 뒤 상대는 가게나 크리에이터뿐이고 "관심 보내기"(캠페인)는 없다.
    expect([...KEEP_NEXT_ACTION_KINDS]).toEqual(['SEND_OFFER', 'APPLY_STORE']);
    expect([...KEEP_COUNTERPART_KINDS]).toEqual(['STORE', 'CREATOR']);
    expect([...NEW_PROPOSAL_SCREENS]).toEqual(['F1', 'F6']);
    expect([...NEW_PROPOSAL_RECIPIENT_KINDS]).toEqual(['CREATOR', 'STORE']);
    const offered: string[] = [];
    for (const ownerRole of ['STORE', 'CREATOR'] as const) {
      for (const counterpartKind of ['STORE', 'CREATOR'] as const) {
        const step = input({
          ownerRole,
          counterpartKind,
          counterpartId: 'u-other',
          theirPublishedStoreId: 'store-1',
        });
        const next = nextStepFor(step);
        if (next) offered.push(next.kind);
        const target = newProposalFor(step);
        if (target) {
          expect(Object.keys(target).sort()).toEqual([
            'recipientId',
            'recipientKind',
            'screen',
          ]);
        }
      }
    }
    expect(offered.sort()).toEqual(['APPLY_STORE', 'SEND_OFFER']);
  });
});

describe('newProposalFor', () => {
  it('opens F1 for an owner toward a creator', () => {
    expect(newProposalFor(input({ ownerRole: 'STORE' }))).toEqual({
      screen: 'F1',
      recipientKind: 'CREATOR',
      recipientId: CREATOR,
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
    });
  });

  it('gives no new proposal target when the next step is unavailable', () => {
    expect(newProposalFor(input({ visible: false }))).toBeNull();
    expect(newProposalFor(input({ hasOpenRelation: true }))).toBeNull();
    expect(
      newProposalFor(input({ ownerRole: 'CREATOR', counterpartKind: 'STORE' })),
    ).toBeNull();
  });
});

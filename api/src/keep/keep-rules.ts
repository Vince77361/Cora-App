import {
  CollaborationKind,
  CollaborationStage,
  DeliveryStatus,
  DropReason,
  KeepDropReason,
  KeepKind,
} from '@prisma/client';

// 보관함 줄을 만드는 규칙과 "다음 걸음"을 정하는 규칙. 모두 순수 함수다.
// 규칙의 원본은 공통 모델 12장이다. "저장함"(스와이프 저장)과는 별개의 것이다.

export type EndedCollaboration = {
  kind: CollaborationKind;
  stage: CollaborationStage;
  fundedAt: Date | null;
  commissionerId: string;
  creatorId: string;
  dropReason: DropReason | null;
  droppedById: string | null;
  // 끝나기 직전의 단계. 그만두기는 이 칸을 채우지 않으므로, 호출하는 쪽이 INQUIRY에서 그만둔 것이면 INQUIRY를 넘겨야 한다.
  stageBeforeHalt: CollaborationStage | null;
  // 납품 확인 행의 상태(행이 없으면 null). 가게 오퍼의 환급 사유를 가른다: 협업의 멈춤 사유는 운영 환급이 종료 갱신에서 지우므로(R19)
  // 종료 뒤에도 남는 확인 행으로 본다.
  deliveryStatus: DeliveryStatus | null;
};

export type KeepEntryPlan = {
  ownerId: string;
  counterpartId: string;
  kind: KeepKind;
  dropReason: KeepDropReason | null;
};

// 그만두는 사람이 고른 사유 넷. 이 넷만 KeepDropReason과 값이 같아 그대로 줄에 옮길 수 있다.
const CHOSEN_REASONS = ['SCHEDULE', 'BUDGET', 'DIRECTION', 'OTHER'] as const;
type ChosenReason = (typeof CHOSEN_REASONS)[number];

function isChosenReason(reason: DropReason): reason is ChosenReason {
  return (CHOSEN_REASONS as readonly DropReason[]).includes(reason);
}

// 협업이 끝났을 때 양쪽에 만들 줄. 만들 것이 없으면 빈 배열이다.
export function keepEntriesFor(c: EndedCollaboration): KeepEntryPlan[] {
  const both = (
    kind: KeepKind,
    dropReason: KeepDropReason | null,
  ): KeepEntryPlan[] => [
    {
      ownerId: c.commissionerId,
      counterpartId: c.creatorId,
      kind,
      dropReason,
    },
    {
      ownerId: c.creatorId,
      counterpartId: c.commissionerId,
      kind,
      dropReason,
    },
  ];

  if (c.stage === 'SETTLED') return both('COMPLETED', null);

  if (c.kind === 'BRAND_CONTRACT') {
    if (c.stage === 'REFUNDED') return both('DROPPED', 'HALTED_REFUND');
    if (c.stage !== 'DROPPED') return [];
    // 메시지 요청 거절과 차단은 협업이 아니라 거절이라 남기지 않는다. 문의 단계에서 그만둔 것도 같다.
    const reason = c.dropReason;
    if (reason === null || !isChosenReason(reason)) return [];
    if (c.stageBeforeHalt === 'INQUIRY') return [];
    // 누가 그만뒀는지 모르면 사유를 누구 줄에 둘지 정할 수 없어 아무것도 만들지 않는다.
    if (c.droppedById !== c.commissionerId && c.droppedById !== c.creatorId) {
      return [];
    }
    return [
      {
        ownerId: c.commissionerId,
        counterpartId: c.creatorId,
        kind: 'DROPPED',
        dropReason:
          c.droppedById === c.commissionerId ? reason : 'ENDED_BY_OTHER',
      },
      {
        ownerId: c.creatorId,
        counterpartId: c.commissionerId,
        kind: 'DROPPED',
        dropReason: c.droppedById === c.creatorId ? reason : 'ENDED_BY_OTHER',
      },
    ];
  }

  // 가게 오퍼: 결제 전 취소는 보관함에 들어가지 않는다.
  if (c.stage === 'CANCELLED') {
    return c.fundedAt ? both('DROPPED', 'CANCELLED_IN_PROGRESS') : [];
  }
  if (c.stage === 'REFUNDED') {
    // 납품 불인정(확인 행 DISPUTED)은 기한을 지킨 협업의 운영 환급이라 HALTED_REFUND다. 그 밖의 환급은 기한을 놓친 것이다.
    return both(
      'DROPPED',
      c.deliveryStatus === 'DISPUTED' ? 'HALTED_REFUND' : 'MISSED_DEADLINE',
    );
  }
  return [];
}

export type KeepTab = 'ALL' | 'COMPLETED' | 'DROPPED';

// 줄이 보이는 탭. "이번만 할래요"(wantAgain false)로 저장한 완료는 전체에서 빠진다.
export function keepTabOf(e: {
  kind: KeepKind;
  wantAgain: boolean | null;
}): KeepTab[] {
  if (e.kind === 'COMPLETED') {
    return e.wantAgain === false ? ['COMPLETED'] : ['ALL', 'COMPLETED'];
  }
  return ['ALL', 'DROPPED'];
}

export type NextAction = {
  kind: 'SEND_OFFER' | 'LIKE_CREATOR' | 'APPLY_STORE' | 'LIKE_CAMPAIGN';
  targetId: string;
};

export type NextStepInput = {
  ownerRole: 'STORE' | 'BRAND' | 'CREATOR';
  counterpartKind: 'STORE' | 'BRAND' | 'CREATOR';
  counterpartId: string;
  myActiveCampaignId: string | null;
  theirActiveCampaignId: string | null;
  entryCampaignId: string | null;
  theirPublishedStoreId: string | null;
  visible: boolean;
  hasOpenRelation: boolean;
};

// 보관함 줄의 "다음 걸음". 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있으면 없다.
export function nextStepFor(input: NextStepInput): NextAction | null {
  if (!input.visible || input.hasOpenRelation) return null;
  switch (input.ownerRole) {
    case 'STORE':
      return input.counterpartKind === 'CREATOR'
        ? { kind: 'SEND_OFFER', targetId: input.counterpartId }
        : null;
    case 'BRAND':
      // 이 줄의 캠페인과 같은 캠페인으로는 다시 관심을 보낼 것이 없다.
      return input.counterpartKind === 'CREATOR' &&
        input.myActiveCampaignId !== null &&
        input.myActiveCampaignId !== input.entryCampaignId
        ? { kind: 'LIKE_CREATOR', targetId: input.counterpartId }
        : null;
    case 'CREATOR':
      if (input.counterpartKind === 'STORE') {
        return input.theirPublishedStoreId !== null
          ? { kind: 'APPLY_STORE', targetId: input.theirPublishedStoreId }
          : null;
      }
      if (input.counterpartKind === 'BRAND') {
        return input.theirActiveCampaignId !== null &&
          input.theirActiveCampaignId !== input.entryCampaignId
          ? { kind: 'LIKE_CAMPAIGN', targetId: input.theirActiveCampaignId }
          : null;
      }
      return null;
  }
}

export type NewProposalTarget = {
  screen: 'F1' | 'F6' | 'KEEP';
  recipientKind: 'CREATOR' | 'BRAND' | 'STORE';
  recipientId: string;
  campaignId: string | null;
};

// 회고의 "새 제안 만들기"가 여는 곳. 다음 걸음이 없으면 없다.
// 크리에이터가 브랜드에게 내는 제안을 저장하는 규칙이 4번 설계에 없어서 F1을 열지 않고 보관함의 "관심 보내기"로 잇는다.
export function newProposalFor(input: NextStepInput): NewProposalTarget | null {
  const next = nextStepFor(input);
  if (!next) return null;
  switch (next.kind) {
    case 'SEND_OFFER':
      return {
        screen: 'F1',
        recipientKind: 'CREATOR',
        recipientId: input.counterpartId,
        campaignId: null,
      };
    case 'LIKE_CREATOR':
      return {
        screen: 'F1',
        recipientKind: 'CREATOR',
        recipientId: input.counterpartId,
        campaignId: input.myActiveCampaignId,
      };
    case 'APPLY_STORE':
      return {
        screen: 'F6',
        recipientKind: 'STORE',
        recipientId: next.targetId,
        campaignId: null,
      };
    case 'LIKE_CAMPAIGN':
      return {
        screen: 'KEEP',
        recipientKind: 'BRAND',
        recipientId: input.counterpartId,
        campaignId: next.targetId,
      };
  }
}

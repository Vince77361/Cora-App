import {
  CollaborationKind,
  CollaborationStage,
  DeliveryStatus,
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

// 협업이 끝났을 때 양쪽에 만들 줄. 만들 것이 없으면 빈 배열이다.
export function keepEntriesFor(c: EndedCollaboration): KeepEntryPlan[] {
  // 브랜드 계약은 광고주 통합(2026-11-26)으로 없어졌다. 남은 행은 소프트 삭제돼 끝나는 길이 없고, 줄도 만들지 않는다.
  if (c.kind === 'BRAND_CONTRACT') return [];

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
  kind: 'SEND_OFFER' | 'APPLY_STORE';
  targetId: string;
};

export type NextStepInput = {
  ownerRole: 'STORE' | 'CREATOR';
  counterpartKind: 'STORE' | 'CREATOR';
  counterpartId: string;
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
    case 'CREATOR':
      return input.counterpartKind === 'STORE' &&
        input.theirPublishedStoreId !== null
        ? { kind: 'APPLY_STORE', targetId: input.theirPublishedStoreId }
        : null;
  }
}

export type NewProposalTarget = {
  screen: 'F1' | 'F6';
  recipientKind: 'CREATOR' | 'STORE';
  recipientId: string;
};

// 회고의 "새 제안 만들기"가 여는 곳. 다음 걸음이 없으면 없다.
export function newProposalFor(input: NextStepInput): NewProposalTarget | null {
  const next = nextStepFor(input);
  if (!next) return null;
  switch (next.kind) {
    case 'SEND_OFFER':
      return {
        screen: 'F1',
        recipientKind: 'CREATOR',
        recipientId: input.counterpartId,
      };
    case 'APPLY_STORE':
      return {
        screen: 'F6',
        recipientKind: 'STORE',
        recipientId: next.targetId,
      };
  }
}

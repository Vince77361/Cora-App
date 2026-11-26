import { OfferParty, OfferStatus } from '@prisma/client';
import { PROPOSAL_POLICY } from './collaboration-policy';

// 오퍼의 "지금 상태"와 "응답할 차례"를 정하는 순수 함수. 시각과 DB를 모른다(시각은 인자로 받는다).
// 오퍼 모듈(제안함 F3)과 대화 모듈(오퍼 방 머리)이 같은 함수로 차례를 계산해야 둘이 다르게 보이지 않는다(설계 R21).
// 오퍼 모듈이 대화 모듈을 import하므로 대화 쪽이 오퍼 모듈을 부르면 순환이라 공용 자리에 둔다.
// 오퍼 모듈의 offer-rules.ts·proposal-rules.ts가 같은 이름으로 다시 내보낸다.

const SECOND_MS = 1000;

// 규칙이 보는 오퍼의 필드만. Prisma Offer 행이 그대로 들어간다.
export interface OfferTimes {
  status: OfferStatus;
  expiresAt: Date;
  paymentDueAt: Date | null;
  declinedAt: Date | null;
}

// 저장된 상태가 아니라 "지금 이 시각이면 어떤 상태여야 하는가". 만료는 시각이 지나면 저절로 되므로
// 저장된 값이 뒤처질 수 있고, 읽는 곳이 이 값과 저장된 값이 다르면 그 자리에서 맞춰 저장한다.
export function storedStatusAt(offer: OfferTimes, now: Date): OfferStatus {
  if (offer.status === 'SENT' && offer.expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  if (
    offer.status === 'ACCEPTED' &&
    offer.paymentDueAt !== null &&
    offer.paymentDueAt.getTime() <= now.getTime()
  ) {
    return 'EXPIRED';
  }
  return offer.status;
}

// 거절 직후 30초는 되돌릴 수 있는 시간이다. 그동안 사장님에게는 거절이 보이지 않는다.
export function canUndoDecline(offer: OfferTimes, now: Date): boolean {
  return (
    offer.status === 'DECLINED' &&
    offer.declinedAt !== null &&
    offer.declinedAt.getTime() +
      PROPOSAL_POLICY.declineUndoSeconds * SECOND_MS >
      now.getTime()
  );
}

// 제안함의 묶음. 차례가 나인 것, 상대가 답할 차례인 것, 끝난 것.
export const PROPOSAL_GROUPS = ['MY_TURN', 'WAITING', 'ENDED'] as const;
export type ProposalGroup = (typeof PROPOSAL_GROUPS)[number];

export interface ProposalOfferState extends OfferTimes {
  turn: OfferParty;
}

// 제안함에서 이 오퍼가 어느 묶음인가. 저장된 상태가 아니라 지금 시각의 상태로 본다(만료는 저장이 뒤처질 수 있어서).
// 크리에이터가 방금 거절해 30초 안에 되돌릴 수 있는 오퍼는 사장님에게 아직 거절로 보이지 않아 기다리는 중이다.
export function proposalGroup(
  offer: ProposalOfferState,
  me: OfferParty,
  now: Date,
): ProposalGroup {
  const status = storedStatusAt(offer, now);
  if (status === 'SENT') return offer.turn === me ? 'MY_TURN' : 'WAITING';
  if (status === 'DECLINED' && me === 'STORE' && canUndoDecline(offer, now)) {
    return 'WAITING';
  }
  return 'ENDED';
}

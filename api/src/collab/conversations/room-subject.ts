import {
  Collaboration,
  CollaborationKind,
  ContentFormat,
  Conversation,
  ConversationMember,
  Offer,
  OfferParty,
  OfferVersion,
} from '@prisma/client';
import { proposalGroup } from '../../core/common/offer-turn';
import { maxCashBurden } from '../../accounts/stores/reward-terms';

// 방의 주인은 "협업 또는 오퍼"다(설계 2026-11-25 5.2). 오퍼 방은 제안 단계의 가게 오퍼 방이라 협업이 아직 없다.
// 오퍼는 최신 판본 하나(번호 내림차순 첫 줄)와 가게의 주인을 함께 읽는다: 방 머리의 요약과 "내 차례"에 쓴다.
export type RoomOffer = Offer & {
  store: { id: string; ownerId: string };
  versions: OfferVersion[];
};

export type Room = Conversation & {
  collaboration: Collaboration | null;
  offer: RoomOffer | null;
  members: ConversationMember[];
};

export type RoomSubject =
  | { kind: 'COLLABORATION'; collaboration: Collaboration }
  | { kind: 'OFFER'; offer: RoomOffer; store: { id: string; ownerId: string } };

// 협업이 붙은 방은 협업 방이다(수락된 가게 오퍼의 방은 오퍼와 협업을 둘 다 가진다 — 수락 뒤에는 협업의 단계가 방을 정한다).
// 둘 다 없는 방은 DB CHECK(conversations_owner)가 막는 불변식을 깬 것이라 던진다.
export function roomSubjectOf(
  room: Pick<Room, 'collaboration' | 'offer'>,
): RoomSubject {
  if (room.collaboration) {
    return { kind: 'COLLABORATION', collaboration: room.collaboration };
  }
  if (room.offer) {
    return { kind: 'OFFER', offer: room.offer, store: room.offer.store };
  }
  throw new Error('대화방에 협업도 오퍼도 없어요.');
}

// 방의 두 사람과 맥락. 이름·사진·역할을 협업 방과 오퍼 방에서 같은 길로 만들려고 한 모양으로 맞춘다.
// 오퍼 방의 맡긴 쪽은 오퍼한 가게의 주인이다.
export interface RoomParties {
  kind: CollaborationKind;
  commissionerId: string;
  creatorId: string;
  storeId: string | null;
  campaignId: string | null;
}

export function partiesOf(subject: RoomSubject): RoomParties {
  if (subject.kind === 'COLLABORATION') {
    const { collaboration } = subject;
    return {
      kind: collaboration.kind,
      commissionerId: collaboration.commissionerId,
      creatorId: collaboration.creatorId,
      storeId: collaboration.storeId,
      campaignId: collaboration.campaignId,
    };
  }
  return {
    kind: 'STORE_OFFER',
    commissionerId: subject.store.ownerId,
    creatorId: subject.offer.creatorId,
    storeId: subject.store.id,
    campaignId: null,
  };
}

// 오퍼 방 머리의 재료: 최신 판본 요약 한 줄("판본 {n} · {형식} {편 수}편 · 최대 {금액}원")과 "내가 응답할 차례"인지.
export interface OfferHead {
  version: number;
  format: ContentFormat;
  pieces: number;
  maxCashBurden: number;
  myTurn: boolean;
}

// 차례는 제안함(F3)과 같은 함수(proposalGroup)로 정한다(설계 R21). 읽는 사람이 가게 주인이면 STORE, 아니면 CREATOR다
// (방을 읽는 사람은 멤버 두 사람뿐이다). 기한이 지났거나 끝난 오퍼는 아무의 차례도 아니다.
export function offerHeadOf(
  offer: RoomOffer,
  viewerId: string,
  now: Date,
): OfferHead {
  const latest = offer.versions[0];
  if (!latest) throw new Error('오퍼에 판본이 없어요.');
  const me: OfferParty = viewerId === offer.store.ownerId ? 'STORE' : 'CREATOR';
  return {
    version: latest.number,
    format: latest.format,
    pieces: latest.pieces,
    maxCashBurden: maxCashBurden(latest),
    myTurn: proposalGroup(offer, me, now) === 'MY_TURN',
  };
}

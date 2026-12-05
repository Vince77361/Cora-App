import { ContentFormat, OfferKind, OfferStatus } from '@prisma/client';
import {
  ConnectPlatform,
  isSnsPlatformOpen,
  platformOfFormat,
} from '../../core/integrations/platform-metrics';
import { BID_RESPONSE_DAYS } from '../bids/bid-rules';
import { PAYMENT_DUE_DAYS } from '../collaborations/collaboration-stage';
import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import {
  canUndoDecline,
  type OfferTimes,
  storedStatusAt,
} from '../../core/common/offer-turn';

// 오퍼 상태 규칙은 모두 순수 함수다. 시각은 인자로 받는다(Clock은 서비스가 쥔다).
// 결제 기한은 협업의 첫 상태를 정하는 collaboration-stage가 원본이다. 읽는 쪽이 이 파일에서 그대로 쓰도록 다시 내보낸다.
export { PAYMENT_DUE_DAYS };
// 지금 상태와 거절 되돌리기는 대화 모듈도 쓰는 공용 규칙(core/common/offer-turn)이 원본이다. 기존 import가 그대로 되게 다시 내보낸다.
export { canUndoDecline, storedStatusAt };
export type { OfferTimes };
export const DECLINE_UNDO_SECONDS = PROPOSAL_POLICY.declineUndoSeconds;

const DAY_MS = 24 * 60 * 60 * 1000;

// 응답 기한(일). 보통 오퍼는 7일, 빠른 입찰은 2일이다(입찰 설계 2장). 오퍼를 만들 때와 판본을 낼 때 모두 이 값으로 기한을 정한다.
export function responseDays(kind: OfferKind): number {
  return kind === 'BID' ? BID_RESPONSE_DAYS : PROPOSAL_POLICY.responseDays;
}

export const OFFER_VIEWS = [
  'WAITING',
  'ACCEPTED',
  'DECLINED',
  'EXPIRED',
  'CANCELLED',
] as const;
export type OfferView = (typeof OFFER_VIEWS)[number];

function viewOf(status: OfferStatus): OfferView {
  return status === 'SENT' ? 'WAITING' : status;
}

export function viewForStore(offer: OfferTimes, now: Date): OfferView {
  const status = storedStatusAt(offer, now);
  if (status === 'DECLINED' && canUndoDecline(offer, now)) return 'WAITING';
  return viewOf(status);
}

export function viewForCreator(offer: OfferTimes, now: Date): OfferView {
  return viewOf(storedStatusAt(offer, now));
}

// 수락됐고 아직 기한 전일 때만 남은 날(올림). 3일 기한이 막 시작되면 3.
export function paymentDaysLeft(offer: OfferTimes, now: Date): number | null {
  if (storedStatusAt(offer, now) !== 'ACCEPTED' || !offer.paymentDueAt) {
    return null;
  }
  return Math.ceil((offer.paymentDueAt.getTime() - now.getTime()) / DAY_MS);
}

// 조회수 수당을 받으려면 인스타그램을 연결해 조회수를 읽을 수 있어야 한다(공통 모델 2장).
// 릴스와 카드뉴스에 조회수 수당(다른 보상과 함께여도)이 있는데 연결이 없으면 수락할 수 없다.
// 쇼츠와 블로그의 조회수는 이 연결로 읽지 않는다.
export function needsInstagram(
  terms: { format: ContentFormat; perViewCap: number | null },
  connected: boolean,
): boolean {
  if (connected) return false;
  if (terms.format !== 'REELS' && terms.format !== 'CARD_NEWS') return false;
  return terms.perViewCap !== null;
}

// 응답의 requiredConnection 값. 앱이 "연결하러 가기"를 어느 플랫폼으로 보낼지 정한다.
export const REQUIRED_CONNECTIONS = ['INSTAGRAM', 'TIKTOK', 'THREADS'] as const;
export type RequiredConnection = (typeof REQUIRED_CONNECTIONS)[number];

// 오퍼를 수락하려면 어느 연결이 필요한가(2단계 설계 Ruling 3·4). 없으면 null이다.
// - 인스타그램: 지금 규칙 그대로(needsInstagram, 조회수 수당이 있을 때만).
// - 틱톡·스레드: 그 플랫폼이 열려 있으면 보상 종류와 상관없이 연결이 있어야 한다(제출 때 소유 확인을 하므로).
//   닫혀 있으면 연결할 수도 없고 조회수도 읽지 않으므로 요구하지 않는다(수당은 만들 때 이미 막힌다).
export function requiredConnectionFor(
  terms: { format: ContentFormat; perViewCap: number | null },
  connected: { instagram: boolean; active: ReadonlySet<ConnectPlatform> },
  openPlatforms: readonly string[],
): RequiredConnection | null {
  const platform = platformOfFormat(terms.format);
  if (platform === 'INSTAGRAM') {
    return needsInstagram(terms, connected.instagram) ? 'INSTAGRAM' : null;
  }
  if (
    platform !== null &&
    isSnsPlatformOpen(platform, openPlatforms) &&
    !connected.active.has(platform)
  ) {
    return platform;
  }
  return null;
}

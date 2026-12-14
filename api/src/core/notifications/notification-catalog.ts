import {
  NotificationGlyph,
  NotificationKind,
  NotificationSwitch,
  NotificationTab,
} from '@prisma/client';
import { josa } from '../common/josa';
import { kstDateHourLabel } from '../common/kst';

// 앱이 화면으로 바꾸는 가는 곳. 4~8번 계획이 종류를 더한다.
export type NotificationTarget = {
  kind:
    | 'STORE_APPLICANTS'
    | 'STORE_SENT_OFFERS'
    | 'OFFER_INBOX'
    | 'PAYMENT'
    | 'COLLABORATION'
    | 'WALLET'
    // 제안 상세(id = 오퍼 id). 판본을 주고받는 알림이 간다.
    | 'PROPOSAL'
    // 7일 결과(G1, id = 협업 id). 사장님의 정산 완료 알림이 간다.
    | 'STORE_RESULT'
    // 조회 자료 확인(F4, id = 협업 id). 집계가 끝난 알림이 간다.
    | 'VIEW_REPORT'
    // 서로 관심(id = 협업 id). 앱이 05 시트를 연다.
    | 'MATCH'
    // 조건 판본 화면(id = 협업 id). 조건을 확인하거나 제안했다는 알림이 간다.
    | 'TERMS'
    // 대화방(id = 방 id). 메시지 요청과 그 수락 알림이 간다.
    | 'CONVERSATION'
    // 계약 화면(id = 협업 id). 크리에이터의 동의와 계약 체결 알림이 간다.
    | 'CONTRACT'
    // 사장님의 저장함 "보낸 관심" 탭(id 없음). 하트를 보낸 크리에이터가 지원해서 서로 관심이 닿은 알림이 간다.
    | 'STORE_INTERESTS'
    // 가게 상세(id = 가게 id). 크리에이터에게 가는 같은 알림이다.
    | 'STORE_DETAIL'
    // 기획 가이드(13, id = 협업 id). 검토 요청과 방향 수정 요청 알림이 간다.
    | 'GUIDE'
    // 초안 검토(14, id = 초안 판본 id). 초안 제출과 댓글·승인 알림이 간다.
    | 'DRAFT_REVIEW';
  id: string | null;
};

export type NotificationParams = Record<string, string | number>;

// notify가 받아야 하는 값의 모양. 숫자는 0도 값으로 본다(없는 것은 undefined, null, 숫자가 아닌 것).
export type RequiredParams = Record<string, 'number' | 'string'>;

export interface CatalogEntry {
  // null은 알림함에 남기지 않는 종류(5번 계획의 대화 메시지)다.
  tab: NotificationTab | null;
  switch: NotificationSwitch;
  glyph: NotificationGlyph | null;
  // 문구가 쓰는 값. 빠지면 "0원", "0일"처럼 틀린 문구가 줄로 남으므로 notify가 줄을 만들기 전에 거절한다.
  // render의 기본값은 이미 저장된 줄(상대가 탈퇴해 사본이 지워진 줄)을 읽을 때만 쓴다.
  requiredParams: RequiredParams;
  // 문구에 상대 이름을 쓰는 종류. true면 notify가 actor를 요구한다.
  needsActor: boolean;
  render(input: {
    actorName: string | null;
    params: NotificationParams;
  }): string;
  // 푸시의 제목. 없으면 빈 제목(알림함 문구가 본문이다). 대화 메시지는 보낸 사람 이름이 제목이다.
  pushTitle?(actorName: string | null): string;
}

// 집계 알림이 말하는 "무엇을 센 건지". 블로그 협업은 클릭을 세므로 params.unit이 'CLICK'이면 "클릭 수", 아니면 "조회수"다.
function countedText(params: NotificationParams): string {
  return params.unit === 'CLICK' ? '클릭 수' : '조회수';
}

// 오퍼 문구의 {형식}. 앱의 offer_terms_text.dart formatLabel과 같은 이름이다.
const FORMAT_LABEL: Record<string, string> = {
  SHORTS: '쇼츠',
  REELS: '릴스',
  CARD_NEWS: '카드뉴스',
  BLOG: '블로그 글',
  TIKTOK_VIDEO: '틱톡 영상',
  THREADS_POST: '스레드 글',
};

// params에는 금액을 숫자 그대로 두고, 글자로 바꾸는 것은 여기서 한다. 화면과 푸시가 같은 함수를 쓴다.
function won(value: string | number | undefined): string {
  return `${Number(value ?? 0).toLocaleString('en-US')}원`;
}

// 이름이 없을 때(상대가 지워졌을 때)의 대신 글자.
const CREATOR_FALLBACK = '크리에이터';
const STORE_FALLBACK = '가게';
const OTHER_FALLBACK = '상대';

// 종류마다 탭·스위치·그림·문구를 정한다. 근거는 설계 account-notify-settings 3.2의 표(줄 이름을 주석에 적는다).
// "끌 수 없음"은 ESSENTIAL, 정산 종류의 그림은 WON이다.
export const NOTIFICATION_CATALOG: Record<NotificationKind, CatalogEntry> = {
  // 표 "지원 도착": 매칭 / 새 오퍼와 제안 / 사진.
  APPLICATION_RECEIVED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 지원했어요.`,
  },
  // 표 "오퍼 도착": 매칭 / 새 오퍼와 제안 / 사진. 캔버스 E3 문구가 2번 계획의 푸시 문구를 대신한다.
  OFFER_RECEIVED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: { format: 'string', pieceCount: 'number' },
    needsActor: true,
    render: ({ actorName, params }) => {
      const format = FORMAT_LABEL[String(params.format)] ?? '콘텐츠';
      return `${josa(actorName ?? STORE_FALLBACK, '이/가')} ${format} ${params.pieceCount ?? 1}편 오퍼를 보냈어요.`;
    },
  },
  // 표 "오퍼 수락": 매칭 / 새 오퍼와 제안 / 사진.
  OFFER_ACCEPTED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 오퍼를 수락했어요.`,
  },
  // 표 "오퍼 거절 (30초 뒤)": 매칭 / 새 오퍼와 제안 / 사진.
  OFFER_DECLINED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 이번 오퍼는 함께하기 어렵대요.`,
  },
  // 표 "결제 완료, 링크 제출, 제출 기한, 취소·취소 요청, 미제출 종료" 줄: 협업 / 끌 수 없음 / 사진.
  PAYMENT_FUNDED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${josa(actorName ?? STORE_FALLBACK, '이/가')} 결제했어요. 방문하고 촬영해 주세요.`,
  },
  // 같은 줄(링크 제출).
  CONTENT_SUBMITTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 콘텐츠를 올렸어요.`,
  },
  // 같은 줄(제출 기한).
  SUBMIT_REMINDER: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: { days: 'number' },
    needsActor: false,
    render: ({ params }) =>
      `콘텐츠 제출 기한이 ${params.days ?? 0}일 남았어요.`,
  },
  // 같은 줄(미제출 종료).
  UNSUBMITTED_ENDED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: false,
    render: () => '제출 기한이 지나 협업이 종료됐어요.',
  },
  // 표 "미제출 환급, 결제 뒤 취소 환급" 줄: 정산 / 끌 수 없음 / ₩.
  UNSUBMITTED_REFUNDED: {
    tab: 'SETTLEMENT',
    switch: 'ESSENTIAL',
    glyph: 'WON',
    requiredParams: { amount: 'number' },
    needsActor: false,
    render: ({ params }) =>
      `기한 안에 콘텐츠가 올라오지 않아 ${josa(won(params.amount), '을/를')} 돌려드려요.`,
  },
  // 표 "결제 뒤 취소 환급"(판단 R20: 크리에이터가 그만둠): 정산 / 끌 수 없음 / ₩.
  CREATOR_CANCELLED: {
    tab: 'SETTLEMENT',
    switch: 'ESSENTIAL',
    glyph: 'WON',
    requiredParams: { amount: 'number' },
    needsActor: true,
    // 식사권만 있는 협업은 돌려줄 돈이 없어 금액이 0이다: 환급 문장은 빼고 그만뒀다는 소식만 낸다(판단 R41).
    render: ({ actorName, params }) => {
      const base = `${actorName ?? CREATOR_FALLBACK}님이 협업을 그만뒀어요.`;
      return Number(params.amount ?? 0) > 0
        ? `${base} ${josa(won(params.amount), '을/를')} 돌려드려요.`
        : base;
    },
  },
  // 표 "결제 완료, 링크 제출, 제출 기한, 취소·취소 요청, 미제출 종료" 줄(취소 요청): 협업 / 끌 수 없음 / 사진.
  CANCEL_REQUESTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${josa(actorName ?? STORE_FALLBACK, '이/가')} 협업 취소를 요청했어요.`,
  },
  // 표 "협업 멈춤 (조회수 실패, 60일, 운영 명령, 신고)": 협업 / 끌 수 없음 / 사진.
  COLLABORATION_HALTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: false,
    render: () => '협업이 잠시 멈췄어요. 운영팀이 확인하고 연락드릴게요.',
  },
  // 계약 전 협의를 상대가 그만뒀다(5번 계획). 그만둔 이유와 이름은 알리지 않는다. 끌 수 없다. 대화방 안내 줄이 같은 말이라
  // 안내 줄의 메시지 푸시는 보내지 않는다(같은 일로 두 번 울리지 않게).
  COLLABORATION_DROPPED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: false,
    render: () => '이번에는 함께하기 어렵대요.',
  },
  // 표 "정산 확정": 정산 / 정산 / ₩. 캔버스 E3 문구.
  SETTLEMENT_CONFIRMED: {
    tab: 'SETTLEMENT',
    switch: 'SETTLEMENT',
    glyph: 'WON',
    requiredParams: { amount: 'number' },
    needsActor: false,
    render: ({ params }) =>
      `정산 ${josa(won(params.amount), '이/가')} 다음 주 수요일에 들어와요.`,
  },
  // 표 "지급 완료": 정산 / 정산 / ₩.
  PAYOUT_DONE: {
    tab: 'SETTLEMENT',
    switch: 'SETTLEMENT',
    glyph: 'WON',
    requiredParams: { amount: 'number' },
    needsActor: false,
    render: ({ params }) => `${josa(won(params.amount), '이/가')} 지급됐어요.`,
  },
  // 표 "정산 뒤 환급": 정산 / 정산 / ₩. 누르면 7일 결과(G1)가 열린다.
  // 돌려줄 돈이 0원이어도 G1로 가는 길이 이 알림뿐이라 보낸다: 금액 문장은 빼고 집계가 끝났다는 소식만 낸다(판단 R41과 같은 분기).
  // 조회수를 세지 않은 협업(고정 현금만)은 fixedOnly로 알려 "조회수 집계"라는 거짓 문장을 피한다(문구는 캔버스 밖).
  SETTLEMENT_REFUNDED: {
    tab: 'SETTLEMENT',
    switch: 'SETTLEMENT',
    glyph: 'WON',
    requiredParams: { amount: 'number' },
    needsActor: false,
    render: ({ params }) => {
      if (Number(params.fixedOnly ?? 0) === 1) return '정산이 끝났어요.';
      const counted = countedText(params);
      return Number(params.amount ?? 0) > 0
        ? `${counted} 집계가 끝났어요. ${josa(won(params.amount), '을/를')} 돌려드려요.`
        : `${counted} 집계가 끝났어요.`;
    },
  },
  // 조회수 집계가 끝나 계산이 만들어졌다: 맡기는 쪽이 자료를 확인한다. 정산 / 끌 수 없음 / WON. 가는 곳은 조회 자료 확인(F4).
  VIEW_REPORT_REQUESTED: {
    tab: 'SETTLEMENT',
    switch: 'ESSENTIAL',
    glyph: 'WON',
    requiredParams: {},
    needsActor: false,
    render: ({ params }) =>
      `${countedText(params)} 집계가 끝났어요. 자료를 확인해 주세요.`,
  },
  // 같은 때 크리에이터가 받는다(확인되면 정산이 이어진다).
  VIEW_REPORT_READY: {
    tab: 'SETTLEMENT',
    switch: 'ESSENTIAL',
    glyph: 'WON',
    requiredParams: {},
    needsActor: false,
    render: ({ params }) =>
      `${countedText(params)} 집계가 끝났어요. 계산을 확인해 보세요.`,
  },
  // 조회수를 연속 3일 읽지 못했다: 크리에이터가 인사이트 캡처를 올린다. 정산 / 끌 수 없음 / WON. 가는 곳은 조회 자료 확인(F4).
  VIEW_EVIDENCE_REQUESTED: {
    tab: 'SETTLEMENT',
    switch: 'ESSENTIAL',
    glyph: 'WON',
    requiredParams: {},
    needsActor: false,
    render: () => '조회수를 읽지 못했어요. 인사이트 캡처를 올려 주세요.',
  },
  // 조회 자료에 이의가 제기됐다: 이의를 낸 사람의 상대가 받는다. 정산 / 끌 수 없음 / WON. 가는 곳은 조회 자료 확인(F4).
  VIEW_REPORT_DISPUTED: {
    tab: 'SETTLEMENT',
    switch: 'ESSENTIAL',
    glyph: 'WON',
    requiredParams: {},
    needsActor: false,
    render: () =>
      '조회 자료에 이의가 제기됐어요. 운영팀이 확인하고 연락드릴게요.',
  },
  // 표 "역제안·다시 보냄·수락·종료": 매칭 / 새 오퍼와 제안 / 사진. 가는 곳은 모두 제안 상세다.
  // 크리에이터가 조건을 바꿔 제안: 사장님이 받는다.
  OFFER_COUNTERED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 조건을 바꿔 제안했어요.`,
  },
  // 사장님이 조건을 바꿔 다시 보냄: 크리에이터가 받는다.
  OFFER_REVISED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${josa(actorName ?? STORE_FALLBACK, '이/가')} 조건을 바꿔 다시 보냈어요.`,
  },
  // 사장님이 크리에이터의 판본을 수락: 크리에이터가 받는다.
  OFFER_ACCEPTED_BY_STORE: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    // 식사권만 있는 판본은 결제가 없어(바로 FUNDED) 결제 약속 문장을 뺀다(판단 R41·P11과 같은 분기, noPayment=1).
    render: ({ actorName, params }) => {
      const base = `${josa(actorName ?? STORE_FALLBACK, '이/가')} 제안을 수락했어요.`;
      return Number(params.noPayment ?? 0) === 1
        ? base
        : `${base} 결제하면 알려드릴게요.`;
    },
  },
  // 어느 쪽이 끝냈든 상대가 받는다. 이름은 끝낸 쪽이다(활동 이름 또는 가게 이름).
  OFFER_ENDED: {
    tab: 'MATCHING',
    switch: 'OFFERS',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님과의 제안이 종료됐어요.`,
  },
  // 표 "서로 관심": 매칭 / 서로 관심 / 사진. 캔버스 E3 문구. 양쪽이 받고, 이름은 상대(브랜드 이름 또는 크리에이터의 활동 이름)다.
  MUTUAL_INTEREST: {
    tab: 'MATCHING',
    switch: 'MUTUAL_INTEREST',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${josa(actorName ?? OTHER_FALLBACK, '과/와')} 서로 관심이 닿았어요.`,
  },
  // 표 "조건 확인": 협업 / 끌 수 없음 / 사진. 캔버스 E3 문구. 숫자 뒤 조사는 마지막 자리의 한글 읽기로 정한다("1을", "2를").
  TERMS_CONFIRMED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: { version: 'number' },
    needsActor: true,
    render: ({ actorName, params }) =>
      `${josa(actorName ?? OTHER_FALLBACK, '이/가')} 조건 버전 ${josa(String(params.version ?? 1), '을/를')} 확인했어요.`,
  },
  // 협업 중에 상대가 돈과 혜택을 바꾼 새 판본을 냈다(5번 설계의 조건 수정 제안과 같은 알림). 끌 수 없다.
  TERMS_PROPOSED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: { version: 'number' },
    needsActor: true,
    render: ({ actorName, params }) =>
      `${josa(actorName ?? OTHER_FALLBACK, '이/가')} 조건 버전 ${josa(String(params.version ?? 1), '을/를')} 제안했어요.`,
  },
  // 크리에이터가 계약에 동의했다(브랜드에게). 끌 수 없다. 대화방 안내 줄이 같은 말이라 안내 줄의 메시지 푸시는 보내지 않는다.
  CREATOR_CONSENTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 계약에 동의했어요.`,
  },
  // 결제가 승인돼 계약이 체결됐다(양쪽에게). 끌 수 없다. 같은 일로 두 번 울리지 않게 안내 줄의 메시지 푸시는 보내지 않는다.
  CONTRACT_CONCLUDED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: false,
    render: () => '계약이 체결됐어요. 이제 제작을 시작할 수 있어요.',
  },
  // 브랜드 계약의 지급이 나갔다(브랜드에게). 정산 / 정산 / ₩. 송금이 끝난 뒤 지급 작업이 보낸다.
  BRAND_FIXED_PAID: {
    tab: 'SETTLEMENT',
    switch: 'SETTLEMENT',
    glyph: 'WON',
    requiredParams: { amount: 'number' },
    needsActor: false,
    render: ({ params }) => {
      // 성과 추가가 있는 계약은 지급액(제작비 + 성과 추가)과 돌려받는 남은 상한을 함께 알린다. 남은 상한이 없으면 지급 문장만이다.
      if (params.refund === undefined) {
        return `제작비 ${josa(won(params.amount), '을/를')} 크리에이터에게 지급했어요.`;
      }
      const paid = `${josa(won(params.amount), '을/를')} 크리에이터에게 지급했어요.`;
      return Number(params.refund) > 0
        ? `${paid} 남은 ${josa(won(params.refund), '은/는')} 돌려드려요.`
        : paid;
    },
  },
  // 크리에이터가 기획 방향 검토를 요청했다(브랜드에게). 협업 / 끌 수 없음 / PEN(✎). 가는 곳은 기획 가이드(13).
  GUIDE_REVIEW_REQUESTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 기획 방향 검토를 요청했어요.`,
  },
  // 브랜드가 기획 방향 수정을 요청했다(크리에이터에게). 같은 줄. 가는 곳은 기획 가이드(13).
  GUIDE_REVISION_REQUESTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${josa(actorName ?? OTHER_FALLBACK, '이/가')} 기획 방향 수정을 요청했어요. 대화에서 의견을 확인해 주세요.`,
  },
  // 크리에이터가 초안 판본을 올렸다(브랜드에게). 협업 / 끌 수 없음 / PEN(✎). 가는 곳은 초안 검토(14, id = 판본 id).
  DRAFT_SUBMITTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: { version: 'number' },
    needsActor: true,
    render: ({ actorName, params }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 초안 v${params.version ?? 0}을 올렸어요.`,
  },
  // 초안에 댓글이 달렸다(상대에게). 같은 줄. 쓴 사람 이름은 문구에 없다(캔버스 E3 "초안 0:12 구간에 댓글이 달렸어요."). {위치}는 보내는 쪽이 만든다.
  DRAFT_COMMENTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: { where: 'string' },
    needsActor: false,
    render: ({ params }) => `초안 ${params.where ?? '구간'}에 댓글이 달렸어요.`,
  },
  // 브랜드가 판본의 게시를 승인했다(크리에이터에게). 같은 줄. 가는 곳은 초안 검토(14, id = 판본 id). 쓴 사람 이름은 문구에 없다.
  DRAFT_APPROVED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: { version: 'number' },
    needsActor: false,
    render: ({ params }) =>
      `판본 v${params.version ?? 0}의 게시가 승인됐어요. 게시하고 링크를 제출해 주세요.`,
  },
  // 브랜드가 수정을 한 번 더 허용했다(크리에이터에게). 같은 줄. 가는 곳은 초안 검토(14, id = 최신 판본 id).
  DRAFT_EXTRA_ALLOWED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${josa(actorName ?? OTHER_FALLBACK, '이/가')} 수정을 한 번 더 허용했어요. 초안을 다시 올릴 수 있어요.`,
  },
  // 제작 시작일에서 14일이 지나도 초안이 없다(크리에이터에게, 그날 한국 시간 10:00). 같은 줄. 가는 곳은 기획 가이드(13, id = 협업 id), 방향을 검토 요청한 뒤(GUIDED)에는 협업(id = 협업 id):
  // 아직 올린 초안이 없어 초안 검토(14)로 보낼 판본이 없고, 13은 검토 요청 뒤 읽기 전용이라 07로 가서 `초안 올리기`로 이어진다. 상대 이름이 문구에 없다.
  DRAFT_DUE_REMINDER: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: {},
    needsActor: false,
    render: () => '제작 시작일에서 14일이 지났어요. 초안을 올려 주세요.',
  },
  // 초안을 올린 지 3일이 지나도 브랜드의 반응이 없다(브랜드에게, 그날 한국 시간 10:00). 같은 줄. 가는 곳은 초안 검토(14, id = 판본 id).
  DRAFT_BRAND_REMINDER: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: 'PEN',
    requiredParams: { version: 'number' },
    needsActor: true,
    render: ({ actorName, params }) =>
      `${actorName ?? CREATOR_FALLBACK}님의 초안 v${params.version ?? 0}이 확인을 기다리고 있어요.`,
  },
  // 납품 확인 요청(사장님에게). 가게 오퍼의 링크 제출이 CONTENT_SUBMITTED를 대신해 보낸다. 협업 / 끌 수 없음.
  // dueAt은 확인 기한(에포크 밀리초)이다. 글자는 한국 시간 "M월 D일 HH시"로 만든다(설계 4.5).
  DELIVERY_CONFIRM_REQUESTED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: { dueAt: 'number' },
    needsActor: true,
    render: ({ actorName, params }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 콘텐츠를 올렸어요. ${kstDateHourLabel(new Date(Number(params.dueAt ?? 0)))}까지 확인해 주세요.`,
  },
  // 납품 확인 완료(크리에이터에게). 사장님이 확인하면 가게 이름이 들어가고, 자동·운영 확인은 이름 없이 말한다.
  // 이름은 선택이라 needsActor는 false다(이미 저장된 줄에서 사본이 지워져도 문구가 이어진다).
  DELIVERY_CONFIRMED: {
    tab: 'COLLABORATION',
    switch: 'ESSENTIAL',
    glyph: null,
    requiredParams: {},
    needsActor: false,
    render: ({ actorName }) =>
      actorName
        ? `${josa(actorName, '이/가')} 납품을 확인했어요.`
        : '납품이 확인됐어요.',
  },
  // 표 "메시지 요청": 브랜드 / 매칭 / 대화 메시지 / 사진. 누르면 11 메시지 요청(대화방)이 열린다.
  MESSAGE_REQUEST: {
    tab: 'MATCHING',
    switch: 'MESSAGES',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? CREATOR_FALLBACK}님이 메시지를 보냈어요.`,
  },
  // 요청을 보낸 사람이 받는다. 문구는 대화방 안내 줄(REQUEST_ACCEPTED)과 같다(캔버스 밖). 탭·스위치는 메시지 요청과 같다.
  MESSAGE_REQUEST_ACCEPTED: {
    tab: 'MATCHING',
    switch: 'MESSAGES',
    glyph: null,
    requiredParams: {},
    needsActor: true,
    render: ({ actorName }) =>
      `${actorName ?? OTHER_FALLBACK}님이 대화를 수락했어요.`,
  },
  // 대화 메시지(5번 계획 Task 4). 알림함에 남기지 않고(탭 없음) 푸시만 한다. E5의 `대화 메시지` 스위치와 방별 알림 끄기가 모두 켜져 있어야 간다.
  // 제목은 보낸 사람 이름, 본문은 미리 보기(60자 + …, 콘텐츠 카드는 `콘텐츠 카드를 보냈어요.`)라 보내는 쪽이 preview로 넘긴다.
  MESSAGE: {
    tab: null,
    switch: 'MESSAGES',
    glyph: null,
    requiredParams: { preview: 'string' },
    needsActor: true,
    render: ({ params }) => String(params.preview ?? ''),
    pushTitle: (actorName) => actorName ?? OTHER_FALLBACK,
  },
};

export interface NotifyActorLike {
  name: string;
}

// notify가 받은 값에서 빠진 것의 이름을 모은다(값은 담지 않는다: 이름과 금액이 로그에 새지 않게).
// 빈 배열이면 그릴 수 있는 입력이다.
export function missingNotifyInputs(
  kind: NotificationKind,
  params: NotificationParams,
  actor: NotifyActorLike | null,
): string[] {
  const entry = NOTIFICATION_CATALOG[kind];
  const missing: string[] = [];
  if (entry.needsActor && (actor?.name ?? '').trim() === '') {
    missing.push('actor');
  }
  for (const [key, type] of Object.entries(entry.requiredParams)) {
    const value = params[key];
    const ok =
      type === 'number'
        ? typeof value === 'number' && Number.isFinite(value)
        : typeof value === 'string' && value !== '';
    if (!ok) missing.push(key);
  }
  return missing;
}

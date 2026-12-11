import { DELETED_USER_NAME } from '../../core/account-deletion/deleted-user-label';
import { josa } from '../../core/common/josa';

// 안내 줄은 코드와 값만 저장하고 문구는 읽는 사람에 맞춰 이 함수가 만든다(Global Constraints).
// 상대에게 그만둔 이유와 차단 사실을 알리는 코드는 만들지 않는다.
export type SystemCode =
  | 'MATCHED'
  | 'OFFER_ACCEPTED'
  | 'REQUEST_ACCEPTED'
  | 'TERMS_PROPOSED'
  | 'TERMS_CONFIRMED'
  | 'TERMS_AGREED'
  | 'CREATOR_CONSENTED'
  | 'CONSENT_VOIDED'
  | 'CONTRACT_CONCLUDED'
  | 'DROPPED'
  // 가게 오퍼의 제안 단계 방(협업 규칙 2). 다른 계획이 뒤에 이어 붙이므로 끝에 둔다.
  | 'OFFER_SENT'
  | 'OFFER_VERSION'
  | 'OFFER_ENDED'
  // 운영팀 메시지(관리자 웹 설계 6장, R12). 운영자는 참여자가 아니라 안내 줄로 넣는다. 다른 계획은 이 뒤에 이어 붙인다.
  | 'OPERATOR_NOTE';

export const SYSTEM_CODES: readonly SystemCode[] = [
  'MATCHED',
  'OFFER_ACCEPTED',
  'REQUEST_ACCEPTED',
  'TERMS_PROPOSED',
  'TERMS_CONFIRMED',
  'TERMS_AGREED',
  'CREATOR_CONSENTED',
  'CONSENT_VOIDED',
  'CONTRACT_CONCLUDED',
  'DROPPED',
  'OFFER_SENT',
  'OFFER_VERSION',
  'OFFER_ENDED',
  'OPERATOR_NOTE',
];

export type SystemParams = Record<string, string | number>;

export interface SystemViewer {
  userId: string;
  role: 'COMMISSIONER' | 'CREATOR';
  // 이 방의 두 사람 중 탈퇴한 사람의 id와 두 사람의 id. 안내 줄은 이름을 쓴 때의 사본이라 저장된 글을 바꾸지 않고
  // 읽을 때 탈퇴한 사람의 이름만 `탈퇴한 사용자`로 가린다(공통 모델 20장). 비워 두면(운영자의 눈) 가리지 않는다.
  deletedUserIds?: ReadonlySet<string>;
  partyIds?: { COMMISSIONER: string; CREATOR: string };
}

// 값이 빠진 옛 줄이 있어도 던지지 않고 빈 글로 읽는다(목록 전체가 깨지지 않게).
const text = (params: SystemParams, key: string): string =>
  String(params[key] ?? '');

// 버전 번호 뒤의 을/를: "1을", "2를"처럼 숫자를 한글로 읽은 마지막 소리에 맞춘다.
const versionWithJosa = (params: SystemParams): string =>
  josa(text(params, 'version'), '을/를');

const isDeleted = (viewer: SystemViewer, userId: unknown): boolean =>
  typeof userId === 'string' && viewer.deletedUserIds?.has(userId) === true;

// 줄 속 이름이 누구 것인지 알 수 있으면(새 줄은 actorUserId를 담는다) 그 사람이 탈퇴했을 때 이름을 가린다.
// actorUserId가 없는 옛 줄은 줄이 말해 주는 만큼만 안다: 수락한 쪽(by)이나 id가 담긴 줄(byId·proposerId)은 가리고,
// 누구 이름인지 줄에서 알 수 없는 옛 OFFER_SENT·OFFER_VERSION·TERMS_CONFIRMED는 그대로 둔다(추측해 엉뚱한 이름을 가리지 않는다).
function actorIdOf(
  code: SystemCode,
  params: SystemParams,
  viewer: SystemViewer,
): unknown {
  if (params.actorUserId !== undefined) return params.actorUserId;
  switch (code) {
    case 'OFFER_ACCEPTED':
      return params.by === 'COMMISSIONER' || params.by === 'CREATOR'
        ? viewer.partyIds?.[params.by]
        : undefined;
    case 'REQUEST_ACCEPTED':
      return params.byId;
    case 'TERMS_PROPOSED':
      return params.proposerId;
    case 'CREATOR_CONSENTED':
      return viewer.partyIds?.CREATOR;
    default:
      return undefined;
  }
}

// 줄에 쓸 이름. 그 사람이 탈퇴했으면 `탈퇴한 사용자`다.
const nameOf = (
  code: SystemCode,
  params: SystemParams,
  viewer: SystemViewer,
  key = 'name',
): string =>
  isDeleted(viewer, actorIdOf(code, params, viewer))
    ? DELETED_USER_NAME
    : text(params, key);

// 저장하는 값(params)의 키:
// MATCHED { commissionerName, creatorName } · OFFER_ACCEPTED { by, name } · REQUEST_ACCEPTED { name, byId }
// TERMS_PROPOSED { name, version, proposerId } · TERMS_CONFIRMED { name, version } · TERMS_AGREED { version }
// CREATOR_CONSENTED { name } · DROPPED { droppedById } · OFFER_SENT { name, actorUserId } · OFFER_VERSION { name, version, actorUserId } · OPERATOR_NOTE { text }.
// OFFER_ACCEPTED { by, name, actorUserId }. actorUserId는 name을 가진 사람의 id로, 탈퇴한 사람의 이름을 읽을 때 가리는 데 쓴다.
// 나머지는 값이 없다.
// OFFER_SENT·OFFER_VERSION의 name은 보낸 쪽의 이름이다(가게면 가게 이름, 크리에이터면 활동 이름). 두 사람에게 같은 글로 보인다.
export function renderSystemLine(
  code: SystemCode,
  params: SystemParams,
  viewer: SystemViewer,
): string {
  switch (code) {
    case 'MATCHED': {
      // 두 이름이 모두 줄에 있어 어느 쪽이 탈퇴했는지는 방의 두 사람 id로 안다.
      const otherId =
        viewer.role === 'CREATOR'
          ? viewer.partyIds?.COMMISSIONER
          : viewer.partyIds?.CREATOR;
      const other = isDeleted(viewer, otherId)
        ? DELETED_USER_NAME
        : viewer.role === 'CREATOR'
          ? text(params, 'commissionerName')
          : text(params, 'creatorName');
      return `${other}님과 서로 관심이 닿았어요. 조건 버전 1이 만들어졌어요.`;
    }
    case 'OFFER_ACCEPTED':
      // 사장님이 크리에이터의 역제안을 수락한 경우는 가게 이름으로 쓴다.
      return params.by === 'COMMISSIONER'
        ? `${josa(nameOf(code, params, viewer), '이/가')} 제안을 수락했어요.`
        : `${nameOf(code, params, viewer)}님이 오퍼를 수락했어요.`;
    case 'REQUEST_ACCEPTED':
      // 수락한 본인에게는 자기 이름 대신 본인 문구로 보인다(계획 표에 본인 문구가 없어 계획 밖 문구). byId가 없는 옛 줄은 이름 문구 그대로다.
      return params.byId !== undefined && params.byId === viewer.userId
        ? '대화를 수락했어요.'
        : `${nameOf(code, params, viewer)}님이 대화를 수락했어요.`;
    case 'TERMS_PROPOSED':
      return params.proposerId === viewer.userId
        ? `조건 버전 ${versionWithJosa(params)} 제안했어요.`
        : `${nameOf(code, params, viewer)}님이 조건 버전 ${versionWithJosa(params)} 제안했어요.`;
    case 'TERMS_CONFIRMED':
      return `${nameOf(code, params, viewer)}님이 조건 버전 ${versionWithJosa(params)} 확인했어요.`;
    case 'TERMS_AGREED':
      return `양쪽이 조건 버전 ${versionWithJosa(params)} 확인했어요.`;
    case 'CREATOR_CONSENTED':
      return `${nameOf(code, params, viewer)}님이 계약에 동의했어요.`;
    case 'CONSENT_VOIDED':
      return '조건이 바뀌어 계약 동의가 취소됐어요.';
    case 'CONTRACT_CONCLUDED':
      return '계약이 체결됐어요.';
    case 'DROPPED':
      return params.droppedById === viewer.userId
        ? '협의를 그만뒀어요.'
        : '이번에는 함께하기 어렵대요.';
    case 'OFFER_SENT':
      return `${nameOf(code, params, viewer)}님이 제안을 보냈어요.`;
    case 'OFFER_VERSION':
      return `${nameOf(code, params, viewer)}님이 판본 ${versionWithJosa(params)} 보냈어요.`;
    case 'OFFER_ENDED':
      // 끝난 까닭(거절·취소·만료·차단)은 쓰지 않는다: 차단 사실을 상대에게 알리지 않는다.
      return '제안이 종료됐어요.';
    case 'OPERATOR_NOTE':
      // 어느 운영자가 썼는지는 드러내지 않는다(감사 기록에만 있다). 보는 사람이 누구든 같은 글이다.
      return `Cora 운영팀: ${text(params, 'text')}`;
  }
}

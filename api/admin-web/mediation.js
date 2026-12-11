// 신고 목록(W6)과 대화 보기(W7)의 순수 규칙(설계 4장 W6·W7, 6.2). DOM 없이 돌아 mediation.test.mjs가 Node에서 확인한다.

// 신고 대상 종류(설계 4장 W6 "사용자·대화방").
export const TARGET_LABELS = { USER: '사용자', CONVERSATION: '대화방' };

// 설계 6.2 [제안] 문구. 서버가 같은 문구를 주지만, 오류 본문이 비어 오면(프록시 등) 이 문구로 대신한다.
export const FORBIDDEN_ROOM = '신고나 분쟁이 있는 대화만 볼 수 있어요.';
export const ROOM_NOT_OPEN = '지금은 이 대화방에 메시지를 보낼 수 없어요.';

// 대화 보기 한도(설계 4장 W7 "최근 50, 더 보기 200", 서버 show-conversation과 같은 값).
export const READ_DEFAULT = 50;
export const READ_MAX = 200;

// 운영팀 메시지 글 한도(설계 6.2: 앞뒤 공백을 지운 뒤 1~500자, 코드 포인트로 센다).
export const NOTE_MAX = 500;

// 서버 text-validation.ts와 같은 규칙: 줄바꿈(\n \r)·탭은 받고 그 밖의 제어 문자는 받지 않는다.
const UNSAFE_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// show-conversation 출력의 "누가 썼는지" 표식을 웹의 이름으로 바꾼다(설계 W7 "의뢰자"·"크리에이터"·"안내" [제안]).
// 서버는 맡긴 쪽(가게 사장님·브랜드)을 "맡긴 쪽"이라 적는다. 표에 없는 표식("참가자 아님" 등)은 이름을 붙이지 않는다.
const WRITER_LABELS = { '맡긴 쪽': '의뢰자', 크리에이터: '크리에이터', 안내: '안내' };

// 메시지 한 줄: `#<번호> <ISO 시각> [<표식>] <내용>`(ops.service.ts showConversation). 내용에는 줄바꿈이 들어 있을 수 있다.
const MESSAGE_LINE = /^#(\d+) (\S+) \[([^\]]+)\] ([\s\S]*)$/;

export function writerLabel(token) {
  return Object.prototype.hasOwnProperty.call(WRITER_LABELS, token) ? WRITER_LABELS[token] : null;
}

// show-conversation의 출력 줄을 머리 줄과 메시지로 나눈다. 배열 한 칸이 메시지 하나다(글 안의 줄바꿈으로 나누지 않는다).
// 모양이 다르거나 표식이 표에 없는 줄은 { raw }로 두어 화면이 서버 줄을 그대로 보여 준다(추측해서 이름을 붙이지 않는다).
export function parseConversationLines(lines) {
  const list = Array.isArray(lines) ? lines.map((l) => String(l)) : [];
  const [header = '', ...rest] = list;
  const messages = rest.map((line) => {
    const m = MESSAGE_LINE.exec(line);
    if (!m) return { raw: line };
    const writer = writerLabel(m[3]);
    if (writer === null) return { raw: line };
    return { seq: Number(m[1]), at: m[2], writer, content: m[4] };
  });
  return { header, messages };
}

// 머리 줄에서 협업 id를 꺼낸다(협업 상세로 돌아가는 링크용). 제안 단계 방은 "협업 없음"이라 null.
const HEADER_COLLABORATION = /· 협업 ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?: |$)/;
export function collaborationIdOfHeader(header) {
  const m = HEADER_COLLABORATION.exec(String(header ?? ''));
  return m ? m[1] : null;
}

// 주소의 limit 값을 1~200 정수로 읽는다. 틀리거나 없으면 기본 50.
export function readLimit(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,3}$/.test(text)) return READ_DEFAULT;
  const n = Number(text);
  return n >= 1 && n <= READ_MAX ? n : READ_DEFAULT;
}

// "더 보기"를 그릴까: 이번에 받은 메시지 수가 한도를 꽉 채웠고 한도가 최대보다 작을 때만(더 있을 수 있다).
export function hasMore(messageCount, limit) {
  return messageCount >= limit && limit < READ_MAX;
}

// 글자 수(코드 포인트, 앞뒤 공백을 지운 뒤). 서버 PostNoteDto·post-note와 같은 셈.
export function noteLength(text) {
  return Array.from(typeof text === 'string' ? text.trim() : '').length;
}

// 운영팀 메시지 글 검사(서버 PostNoteDto와 같은 규칙·문구). 문제가 없으면 null.
export function noteProblem(text) {
  const length = noteLength(text);
  if (length < 1 || length > NOTE_MAX) return `보낼 글은 1자 이상 ${NOTE_MAX}자 이하로 적어 주세요.`;
  if (UNSAFE_CONTROL_CHARS.test(String(text))) return '보낼 글에는 제어 문자를 쓸 수 없어요.';
  return null;
}

// 신고 "처리 완료" 버튼에 쓸 명령. GET /admin/api/commands 목록에 resolve-report가 있을 때만(OPERATOR 이상) 돌려준다.
export function resolveReportSpec(commands) {
  const list = Array.isArray(commands) ? commands : [];
  return list.find((c) => c && c.name === 'resolve-report') ?? null;
}

// 사용자 신고 줄의 "이용 정지" 버튼에 쓸 명령. 목록에 suspend-reported-user가 있을 때만(OPERATOR 이상) 돌려준다.
// 사용자 id는 웹에 보이지 않아서 이 명령은 신고 id를 받는다(서버가 신고에서 대상 사용자를 찾는다).
export function suspendReportedUserSpec(commands) {
  const list = Array.isArray(commands) ? commands : [];
  return list.find((c) => c && c.name === 'suspend-reported-user') ?? null;
}

// 이 신고 줄에 "이용 정지" 버튼을 둘지: 명령이 목록에 있고 사용자 신고일 때만.
export function canSuspendFromReport(spec, report) {
  return Boolean(spec) && report?.targetKind === 'USER';
}

// 신고 줄의 "대화 보기" 링크 주소. 대화방 신고이고 방 id가 uuid 모양일 때만(주소 조작 없이 W7 경로 하나로만 간다).
// 제안 단계 방은 협업이 없어 이 링크로만 W7에 닿는다(Ruling A11 개정). 역할 확인(OPERATOR 이상)은 부르는 쪽이 한다.
const ROOM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function conversationHashOf(report) {
  if (!report || report.targetKind !== 'CONVERSATION') return null;
  const id = String(report.conversationId ?? '');
  return ROOM_ID.test(id) ? `#/conversations/${id.toLowerCase()}` : null;
}

// 대화 화면의 403·409에 보여 줄 문구. 서버가 JSON 오류를 주면 그 문구를(역할 403은 역할 문구다),
// JSON이 아니라 문구를 모르면(code UNKNOWN, 프록시 등) 설계 문구를 쓴다. 그 밖의 상태는 서버 문구 그대로.
export function roomErrorText(status, code, serverMessage) {
  const message = typeof serverMessage === 'string' ? serverMessage.trim() : '';
  const known = message !== '' && code !== 'UNKNOWN';
  if (known) return message;
  if (status === 403) return FORBIDDEN_ROOM;
  if (status === 409) return ROOM_NOT_OPEN;
  return message;
}

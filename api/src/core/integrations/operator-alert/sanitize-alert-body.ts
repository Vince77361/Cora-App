// 운영자 알림은 메일로 나가고(받는 쪽 메일함·전달·백업에 오래 남는다) 작업 큐의 Redis에도 잠시 머문다.
// 알림 본문에는 사용자가 쓴 글(신고 설명, 이의 사유)이 그대로 들어가므로, 어느 길로 나가든 이 함수를 지나게 한다.
// 가리는 것: 전화번호, 이메일, 주민등록번호, 토큰 꼴(JWT·Bearer·긴 무작위 문자열·"token=…" 같은 값), 인증번호.
// 가리지 않는 것: UUID, ISO 시각, 운영 명령(`yarn ops …`)처럼 운영자가 일을 찾아가는 데 필요한 값.
// 계좌번호는 자릿수와 모양이 은행마다 달라 일반 규칙으로 가리면 ID·금액까지 지워 버린다. 그래서 알림에 계좌번호를 싣지 않는 것으로 막고 여기서는 다루지 않는다.

const PHONE_MASK = '[전화번호 가림]';
const EMAIL_MASK = '[이메일 가림]';
const ID_NUMBER_MASK = '[주민등록번호 가림]';
const TOKEN_MASK = '[토큰 가림]';
const SECRET_VALUE_MASK = '[가림]';

// 앞뒤가 영문·숫자·밑줄·하이픈이면 더 긴 식별자(UUID 조각 등)의 일부이므로 건드리지 않는다.
const BEFORE = String.raw`(?<![\w-])`;
const AFTER = String.raw`(?![\w-])`;
const SEP = String.raw`[-.\s]?`;

// 국내 휴대폰(010 등), 서울·지역(02, 031~064), 인터넷전화(070), 수신자부담(080), 안심번호(050x).
const KOREAN_PHONE = new RegExp(
  `${BEFORE}(?:01[016789]|02|0[3-6][1-5]|070|080|050\\d?)${SEP}\\d{3,4}${SEP}\\d{4}${AFTER}`,
  'g',
);
// +82 10-0000-0001, +82 (0)2 123 4567, +82100000XXXX
const INTERNATIONAL_PHONE = new RegExp(
  `(?<![\\w])\\+82${SEP}(?:\\(0\\))?0?\\d{1,2}${SEP}\\d{3,4}${SEP}\\d{4}${AFTER}`,
  'g',
);
const EMAIL =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 앞 여섯 자리가 실제 생년월일 꼴일 때만 잡는다(13자리 숫자 ID·밀리초 시각을 지우지 않게).
const ID_NUMBER = new RegExp(
  `${BEFORE}\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])-?[1-8]\\d{6}${AFTER}`,
  'g',
);
// JWT: 헤더(eyJ…).페이로드.서명. 서명이 비어 있는 형태도 같이 잡는다.
const JWT = /eyJ[\w-]{5,}\.[\w-]{5,}(?:\.[\w-]*)?/g;
const BEARER = /\bBearer\s+[\w.~+/=-]{8,}/gi;
// "token=abc", "password: abc", "인증번호: 123456"처럼 이름이 값을 알려 주는 경우. 짧은 비밀값도 여기서 걸린다.
const NAMED_SECRET =
  /(token|secret|password|passwd|api[_-]?key|authorization|access[_-]?key|토큰|비밀번호|인증번호)(\s*[:=]\s*)([^\s,;]+)/gi;
// 길이 32 이상의 영문·숫자·_-+= 덩어리. 쓸 만한 비밀값(API 키, 기기 토큰, 해시)은 거의 이 모양이다.
const OPAQUE_RUN = /(?<![\w+=-])[\w+=-]{32,}(?![\w+=-])/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BODY_LENGTH = 10_000;
const MAX_SUBJECT_LENGTH = 200;

function maskOpaque(match: string): string {
  if (UUID.test(match)) return match;
  // 글자만 또는 숫자만으로 된 긴 덩어리(긴 영단어 연결, 숫자 목록)는 비밀값으로 보지 않는다.
  if (!/[A-Za-z]/.test(match) || !/\d/.test(match)) return match;
  return TOKEN_MASK;
}

export function sanitizeAlertBody(text: string): string {
  const masked = text
    // JWT와 Bearer를 먼저: 이어지는 긴 덩어리 규칙이 조각만 지우지 않게.
    .replace(JWT, TOKEN_MASK)
    .replace(BEARER, `Bearer ${TOKEN_MASK}`)
    .replace(
      NAMED_SECRET,
      (_all, name: string, sep: string) => `${name}${sep}${SECRET_VALUE_MASK}`,
    )
    .replace(EMAIL, EMAIL_MASK)
    .replace(ID_NUMBER, ID_NUMBER_MASK)
    .replace(INTERNATIONAL_PHONE, PHONE_MASK)
    .replace(KOREAN_PHONE, PHONE_MASK)
    .replace(OPAQUE_RUN, maskOpaque);
  return masked.length > MAX_BODY_LENGTH
    ? `${masked.slice(0, MAX_BODY_LENGTH)}…`
    : masked;
}

// 제목은 한 줄이어야 하고(메일 제목·로그 한 줄), 본문과 같은 가림을 거친다.
export function sanitizeAlertSubject(text: string): string {
  const oneLine = sanitizeAlertBody(text)
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .trim();
  return oneLine.length > MAX_SUBJECT_LENGTH
    ? `${oneLine.slice(0, MAX_SUBJECT_LENGTH)}…`
    : oneLine;
}

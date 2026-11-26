// 관리자 웹 세션 쿠키 읽기·쓰기(설계 3.4). cookie-parser 없이 Cookie 헤더를 직접 읽는다.

export const SESSION_COOKIE_NAME = 'cora_admin';

// 쿠키가 /admin 아래 요청에만 붙어 앱 API(/v1 등)로 새지 않게 한다.
const COOKIE_PATH = '/admin';

// 세션 토큰은 newOpaqueToken의 base64url이다. 헤더를 깨는 글자(;, 공백, 줄바꿈)가 끼어들 수 없게 이 글자만 받는다.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;

// Cookie 헤더에서 이름이 정확히 같은 첫 쿠키 값을 돌려준다. 요청 헤더는 바깥에서 오므로
// 망가진 쌍(이름 없음, '=' 없음, 빈 값)은 건너뛰고 무엇이 와도 던지지 않는다.
// 같은 이름이 여럿이면 브라우저가 더 구체적인 Path를 앞에 보내므로 앞의 것을 쓴다.
export function readCookie(
  header: string | undefined,
  name: string,
): string | null {
  if (typeof header !== 'string' || header === '' || name === '') return null;
  for (const pair of header.split(';')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    if (pair.slice(0, eq).trim() !== name) continue;
    let value = pair.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    if (value !== '') return value;
  }
  return null;
}

// 운영 코드 경로에서는 secure를 항상 true로 넘긴다(Controller Ruling A3). secure: false는 시험에서
// Set-Cookie 모양을 확인하려고 둔 것일 뿐, 실제 응답에서 Secure를 빼는 분기로 쓰지 않는다.
// HttpOnly는 스크립트가 토큰을 읽지 못하게, SameSite=Strict는 다른 사이트에서 보낸 요청에 쿠키가 안 붙게 한다.
export function sessionCookie(
  token: string,
  options: { secure: boolean; maxAgeSec: number },
): string {
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error('세션 토큰에 쿠키에 쓸 수 없는 글자가 있어요.');
  }
  if (!Number.isSafeInteger(options.maxAgeSec) || options.maxAgeSec < 0) {
    throw new Error('세션 쿠키 수명은 0 이상의 정수 초여야 해요.');
  }
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    `Max-Age=${options.maxAgeSec}`,
    `Path=${COOKIE_PATH}`,
    'HttpOnly',
  ];
  if (options.secure) parts.push('Secure');
  parts.push('SameSite=Strict');
  return parts.join('; ');
}

// 브라우저는 이름·Path가 같은 쿠키만 덮어쓰므로 Path와 속성을 세션 쿠키와 똑같이 맞춘다.
// Max-Age를 모르는 옛 브라우저도 지우도록 과거의 Expires를 함께 보낸다.
export function clearedSessionCookie(): string {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    `Path=${COOKIE_PATH}`,
    'HttpOnly',
    'Secure',
    'SameSite=Strict',
  ].join('; ');
}

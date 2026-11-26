// 관리자 API 호출을 한 곳에 모은다(설계 3.4·3.5).
// 같은 출처 쿠키(cora_admin, HttpOnly)로만 인증하고 토큰을 스크립트가 만지지 않는다.
// 모든 요청에 X-Cora-Admin: 1을 붙인다: 상태를 바꾸는 요청은 서버가 이 헤더와 Origin을 요구한다(CSRF 막기).

// 서버의 세션 가드가 쓰는 문구(admin-session.guard.ts SESSION_REQUIRED_MESSAGE)와 같아야 한다.
// 401은 두 뜻이다: 세션이 없거나 끝남(이 문구), 돈 명령의 확인 코드가 틀림("인증 코드를 확인해 주세요.").
// 오류 코드가 둘 다 UNAUTHENTICATED라 문구로만 가를 수 있다. 확인 코드가 틀렸을 때 로그인 화면으로 보내면
// 입력하던 명령 폼을 잃으므로, 이 문구의 401만 세션이 끝난 것으로 본다.
export const SESSION_REQUIRED_MESSAGE = '로그인이 필요해요.';

// fetch 자체가 실패했을 때(서버가 꺼졌거나 네트워크가 끊김) 보여 줄 문구.
export const NETWORK_FAILED_MESSAGE =
  '서버에 연결하지 못했어요. 잠시 뒤에 다시 시도해 주세요.';

const LOGIN_PAGE = './login.html';
// 세션이 끝나 로그인 화면으로 갈 때 보던 화면(해시)을 기억했다가 로그인 뒤 돌아온다. 탭이 닫히면 사라진다.
const RETURN_KEY = 'cora-admin-return';
// 화면 경로(+ 선택: ?쿼리). 같은 페이지 안의 해시만 받는다(다른 주소로 보내지지 않게).
const ROUTE_HASH = /^#\/[A-Za-z0-9/-]{0,200}(\?[A-Za-z0-9=&._%+-]{0,500})?$/;

// 서버 오류 응답 모양: { error: { code, message, details, requestId } }(AllExceptionsFilter).
export class ApiError extends Error {
  constructor(status, code, message, details, requestId) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details ?? null;
    this.requestId = requestId ?? null;
  }

  // 세션이 없거나 끝나서 난 401인가.
  get isSessionRequired() {
    return this.status === 401 && this.message === SESSION_REQUIRED_MESSAGE;
  }

  // 화면에 보여 줄 문구. 입력 검사 실패면 칸별 문구(예: "인증 코드는 숫자 6자리예요.")가 더 구체적이다.
  get displayMessage() {
    if (Array.isArray(this.details)) {
      const first = this.details.find(
        (d) => d && Array.isArray(d.messages) && d.messages.length > 0,
      );
      if (first) return String(first.messages[0]);
    }
    return this.message;
  }
}

// 보던 화면을 기억하고 로그인 화면으로 간다. replace라 뒤로 가기로 빈 화면에 돌아오지 않는다.
export function goToLogin() {
  try {
    if (ROUTE_HASH.test(window.location.hash)) {
      sessionStorage.setItem(RETURN_KEY, window.location.hash);
    }
  } catch {
    // 저장소를 못 쓰면(사생활 보호 모드 등) 첫 화면으로 돌아올 뿐이다.
  }
  window.location.replace(LOGIN_PAGE);
}

// 로그인 뒤 돌아갈 해시. 한 번 읽으면 지운다. 형식이 맞는 해시만 돌려준다(다른 주소로 보내지지 않게).
export function takeReturnHash() {
  try {
    const hash = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return hash !== null && ROUTE_HASH.test(hash) ? hash : '';
  } catch {
    return '';
  }
}

async function errorFrom(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    // JSON이 아닌 오류(프록시 등)는 상태만 남긴다.
  }
  const e = body && typeof body === 'object' ? body.error : null;
  return new ApiError(
    res.status,
    e && typeof e.code === 'string' ? e.code : 'UNKNOWN',
    e && typeof e.message === 'string' ? e.message : `요청이 실패했어요. (${res.status})`,
    e ? e.details : null,
    e ? e.requestId : null,
  );
}

// method: 'GET' | 'POST' | 'DELETE'. path는 /admin/api/로 시작한다.
// options.body: JSON으로 보낼 값. options.signal: 화면을 떠나면 끊는다.
// options.redirectOnSessionLoss(기본 true): 세션이 끝난 401이면 로그인 화면으로 간다.
//   로그인·설정 화면은 false로 부른다(그 화면의 401은 입력이 틀렸다는 뜻이다).
// 성공하면 JSON 본문(204면 null)을 돌려주고, 실패하면 ApiError를 던진다.
export async function apiRequest(method, path, options = {}) {
  const { body, signal, redirectOnSessionLoss = true } = options;
  const headers = { Accept: 'application/json', 'X-Cora-Admin': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
  } catch (cause) {
    if (cause && cause.name === 'AbortError') throw cause;
    throw new ApiError(0, 'NETWORK', NETWORK_FAILED_MESSAGE, null, null);
  }

  if (!res.ok) {
    const error = await errorFrom(res);
    // /me는 화면을 열 때 세션을 확인하는 요청이라 어떤 401이든 로그인이 필요하다는 뜻이다.
    const sessionLost =
      error.isSessionRequired || (res.status === 401 && path === '/admin/api/me');
    if (redirectOnSessionLoss && sessionLost) goToLogin();
    throw error;
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text === '' ? null : JSON.parse(text);
}

export const api = {
  get: (path, options) => apiRequest('GET', path, options),
  post: (path, body, options = {}) => apiRequest('POST', path, { ...options, body }),
  del: (path, options) => apiRequest('DELETE', path, options),
};

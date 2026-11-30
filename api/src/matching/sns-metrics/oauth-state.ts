import {
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import {
  API_METRIC_PLATFORMS,
  ApiMetricPlatform,
} from '../../core/integrations/platform-metrics';

// 로그인 CSRF를 막는 서명된 OAuth state와 PKCE 값(1단계 설계 5장).
// 순수 함수다: 시각은 Clock에서 받은 값을 인자로 넘겨 받는다(만료 시험이 실제 시간을 기다리지 않게).

export interface OAuthStatePayload {
  creatorId: string;
  platform: ApiMetricPlatform;
}

export type OAuthStateResult =
  | { ok: true; payload: OAuthStatePayload }
  | { ok: false; reason: 'MALFORMED' | 'BAD_SIGNATURE' | 'EXPIRED' };

const STATE_TTL_MS = 10 * 60 * 1000;
// 정상 state는 수백 자다. 서명·JSON 해석 전에 터무니없이 긴 입력을 잘라 낸다.
const MAX_STATE_LENGTH = 4096;
const KEY_BYTES = 32;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

// 암호화 키와 같은 뿌리에서 용도별 키를 유도한다. 서명 키와 PKCE 키가 섞이면
// state 서명이 곧 code_verifier가 될 수 있어서 info로 나눈다.
function deriveKey(key: Buffer, info: string): Buffer {
  assertKey(key);
  return Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), info, KEY_BYTES));
}

// 키가 없거나 길이가 틀리면 만들지도 검증하지도 않는다(서명이 의미 없는 값이 되기 때문).
function assertKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw new Error(`oauth state key must be ${KEY_BYTES} bytes`);
  }
}

function sign(key: Buffer, body: string): string {
  return createHmac('sha256', deriveKey(key, 'sns-oauth-state'))
    .update(body)
    .digest('base64url');
}

export function createOAuthState(
  key: Buffer,
  payload: OAuthStatePayload,
  now: Date,
): string {
  const json = JSON.stringify({
    c: payload.creatorId,
    p: payload.platform,
    n: randomBytes(16).toString('base64url'),
    e: now.getTime() + STATE_TTL_MS,
  });
  const body = Buffer.from(json, 'utf8').toString('base64url');
  return `${body}.${sign(key, body)}`;
}

// creatorId가 로그인 사용자와 같은지, platform이 경로와 같은지는 호출한 서비스가 비교한다.
// 이 함수는 서명·만료·형식만 보고 payload를 돌려준다.
export function verifyOAuthState(
  key: Buffer,
  state: string,
  now: Date,
): OAuthStateResult {
  assertKey(key);
  if (typeof state !== 'string' || state.length > MAX_STATE_LENGTH) {
    return malformed();
  }
  const parts = state.split('.');
  if (parts.length !== 2) return malformed();
  const [body, signature] = parts;
  if (!BASE64URL.test(body) || !BASE64URL.test(signature)) return malformed();

  // 같은 인코딩의 문자열 바이트끼리 상수 시간으로 비교한다(길이가 다르면 비교 전에 거절).
  const expected = Buffer.from(sign(key, body), 'utf8');
  const actual = Buffer.from(signature, 'utf8');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, reason: 'BAD_SIGNATURE' };
  }

  const payload = parsePayload(body);
  if (payload === null) return malformed();
  // now가 Invalid Date(NaN)여도 열린 채로 통과하지 않게 "아직 안 지났다"가 참일 때만 받는다.
  if (!(now.getTime() < payload.expiresAt)) {
    return { ok: false, reason: 'EXPIRED' };
  }
  return {
    ok: true,
    payload: { creatorId: payload.creatorId, platform: payload.platform },
  };
}

function malformed(): OAuthStateResult {
  return { ok: false, reason: 'MALFORMED' };
}

// 서명이 맞아도 모양이 틀리면(다른 버전·손으로 만든 값) 받지 않는다.
function parsePayload(body: string): {
  creatorId: string;
  platform: ApiMetricPlatform;
  expiresAt: number;
} | null {
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const { c, p, n, e } = raw as Record<string, unknown>;
  if (
    typeof c !== 'string' ||
    c.length === 0 ||
    typeof n !== 'string' ||
    typeof e !== 'number' ||
    !Number.isFinite(e) ||
    typeof p !== 'string' ||
    !(API_METRIC_PLATFORMS as readonly string[]).includes(p)
  ) {
    return null;
  }
  return { creatorId: c, platform: p as ApiMetricPlatform, expiresAt: e };
}

// 호출하는 쪽은 verifyOAuthState를 통과한 state에만 부른다(이 함수는 state를 검증하지 않고 아무 문자열에도 값을 만든다).
// PKCE code_verifier. 저장소 없이 state만으로 다시 만들 수 있어서 콜백에서 verifier를 따로 보관하지 않는다.
// 32바이트 HMAC을 base64url로 쓰면 43자로 RFC 7636의 최소 길이를 채운다.
export function pkceVerifierFor(key: Buffer, state: string): string {
  return createHmac('sha256', deriveKey(key, 'sns-oauth-pkce'))
    .update(state)
    .digest('base64url');
}

// S256 code_challenge.
export function pkceChallengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

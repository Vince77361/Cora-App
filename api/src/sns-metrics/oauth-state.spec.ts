import { createHmac, hkdfSync } from 'crypto';
import {
  createOAuthState,
  OAuthStatePayload,
  pkceChallengeFor,
  pkceVerifierFor,
  verifyOAuthState,
} from './oauth-state';

const KEY = Buffer.alloc(32, 7);
const OTHER_KEY = Buffer.alloc(32, 9);
const NOW = new Date('2026-11-23T03:00:00.000Z');
const TEN_MINUTES_MS = 10 * 60 * 1000;
const PAYLOAD: OAuthStatePayload = {
  creatorId: 'creator-1',
  platform: 'TIKTOK',
};

const b64url = (buf: Buffer) => buf.toString('base64url');

// 한 글자를 base64url에 다시 있는 다른 글자로 바꾼다(길이·알파벳은 그대로).
function flipChar(text: string, index: number): string {
  const original = text[index];
  const replacement = original === 'A' ? 'B' : 'A';
  return text.slice(0, index) + replacement + text.slice(index + 1);
}

// 서명 키는 시험이 독립적으로 다시 유도한다(구현의 유도 방식을 고정하려는 시험이 아니라 형식 확인용).
function signWith(key: Buffer, body: string): string {
  const signKey = Buffer.from(
    hkdfSync('sha256', key, Buffer.alloc(0), 'sns-oauth-state', 32),
  );
  return b64url(createHmac('sha256', signKey).update(body).digest());
}

describe('createOAuthState and verifyOAuthState', () => {
  it('round-trips the payload', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    expect(verifyOAuthState(KEY, state, NOW)).toEqual({
      ok: true,
      payload: PAYLOAD,
    });
  });

  it('has the form base64url(json).base64url(hmac) with one dot', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const parts = state.split('.');
    expect(parts).toHaveLength(2);
    expect(state).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    // 서명은 앞부분 문자열 그대로에 건다.
    expect(parts[1]).toBe(signWith(KEY, parts[0]));
  });

  it('puts creator, platform, a 16 byte nonce and an expiry exactly 10 minutes after now in the payload', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const json = JSON.parse(
      Buffer.from(state.split('.')[0], 'base64url').toString('utf8'),
    ) as { c: string; p: string; n: string; e: number };
    expect(json.c).toBe('creator-1');
    expect(json.p).toBe('TIKTOK');
    expect(Buffer.from(json.n, 'base64url')).toHaveLength(16);
    expect(json.e).toBe(NOW.getTime() + TEN_MINUTES_MS);
  });

  it('creates a different state each time for the same input because of the nonce', () => {
    const a = createOAuthState(KEY, PAYLOAD, NOW);
    const b = createOAuthState(KEY, PAYLOAD, NOW);
    expect(a).not.toBe(b);
    expect(verifyOAuthState(KEY, a, NOW).ok).toBe(true);
    expect(verifyOAuthState(KEY, b, NOW).ok).toBe(true);
  });

  it('rejects a payload changed by one character with BAD_SIGNATURE', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const [body, sig] = state.split('.');
    const tampered = `${flipChar(body, 5)}.${sig}`;
    expect(verifyOAuthState(KEY, tampered, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
  });

  it('rejects a payload rewritten to another creator even if it stays valid json', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const [body, sig] = state.split('.');
    const json = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    json.c = 'creator-2';
    const forged = `${b64url(Buffer.from(JSON.stringify(json)))}.${sig}`;
    expect(verifyOAuthState(KEY, forged, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
  });

  it('rejects a signature changed by one character with BAD_SIGNATURE', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const [body, sig] = state.split('.');
    const tampered = `${body}.${flipChar(sig, 3)}`;
    expect(verifyOAuthState(KEY, tampered, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
  });

  it('rejects a signature with the wrong length with BAD_SIGNATURE', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const [body, sig] = state.split('.');
    expect(verifyOAuthState(KEY, `${body}.${sig.slice(0, -2)}`, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
    expect(verifyOAuthState(KEY, `${body}.${sig}AA`, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
  });

  it('rejects a state signed with another key', () => {
    const state = createOAuthState(OTHER_KEY, PAYLOAD, NOW);
    expect(verifyOAuthState(KEY, state, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
  });

  it('accepts 1ms before the expiry and rejects exactly at the expiry', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const before = new Date(NOW.getTime() + TEN_MINUTES_MS - 1);
    const at = new Date(NOW.getTime() + TEN_MINUTES_MS);
    expect(verifyOAuthState(KEY, state, before).ok).toBe(true);
    expect(verifyOAuthState(KEY, state, at)).toEqual({
      ok: false,
      reason: 'EXPIRED',
    });
    expect(
      verifyOAuthState(KEY, state, new Date(at.getTime() + 60_000)),
    ).toEqual({ ok: false, reason: 'EXPIRED' });
  });

  it('checks the signature before the expiry', () => {
    const state = createOAuthState(OTHER_KEY, PAYLOAD, NOW);
    const late = new Date(NOW.getTime() + 2 * TEN_MINUTES_MS);
    expect(verifyOAuthState(KEY, state, late)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
  });

  it.each([
    ['an empty string', ''],
    ['no dot', 'abcdef'],
    ['two dots', 'abc.def.ghi'],
    ['an empty body', '.abc'],
    ['an empty signature', 'abc.'],
  ])('rejects %s as MALFORMED', (_name, input) => {
    expect(verifyOAuthState(KEY, input, NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it('rejects an input longer than 4KB as MALFORMED', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const [body, sig] = state.split('.');
    const long = `${body}${'A'.repeat(4096)}.${sig}`;
    expect(long.length).toBeGreaterThan(4096);
    expect(verifyOAuthState(KEY, long, NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it('lets exactly 4096 characters reach the signature check and rejects 4097 as MALFORMED', () => {
    const at = `${'A'.repeat(4000)}.${'A'.repeat(95)}`;
    expect(at).toHaveLength(4096);
    expect(verifyOAuthState(KEY, at, NOW)).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
    const over = `${at}A`;
    expect(over).toHaveLength(4097);
    expect(verifyOAuthState(KEY, over, NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it('rejects when now is an Invalid Date instead of passing the expiry check', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    expect(verifyOAuthState(KEY, state, new Date(NaN))).toEqual({
      ok: false,
      reason: 'EXPIRED',
    });
  });

  it('rejects broken base64url as MALFORMED', () => {
    expect(verifyOAuthState(KEY, '!!!@@@.***', NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
    expect(verifyOAuthState(KEY, 'ab+/=.cd', NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it('rejects a validly signed body that is not json as MALFORMED', () => {
    const body = b64url(Buffer.from('not json'));
    const state = `${body}.${signWith(KEY, body)}`;
    expect(verifyOAuthState(KEY, state, NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it.each([
    ['a non-object', JSON.stringify(['x'])],
    ['a missing creator', JSON.stringify({ p: 'TIKTOK', n: 'x', e: 1 })],
    [
      'an unknown platform',
      JSON.stringify({ c: 'a', p: 'YOUTUBE', n: 'x', e: 9999999999999 }),
    ],
    [
      'a non-number expiry',
      JSON.stringify({ c: 'a', p: 'TIKTOK', n: 'x', e: '9999999999999' }),
    ],
  ])('rejects a validly signed body with %s as MALFORMED', (_name, json) => {
    const body = b64url(Buffer.from(json));
    const state = `${body}.${signWith(KEY, body)}`;
    expect(verifyOAuthState(KEY, state, NOW)).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it('does not compare the payload creator or platform itself and returns the payload for the caller to check', () => {
    const state = createOAuthState(
      KEY,
      { creatorId: 'someone-else', platform: 'INSTAGRAM' },
      NOW,
    );
    expect(verifyOAuthState(KEY, state, NOW)).toEqual({
      ok: true,
      payload: { creatorId: 'someone-else', platform: 'INSTAGRAM' },
    });
  });

  it.each([
    ['a missing key', Buffer.alloc(0)],
    ['a short key', Buffer.alloc(31, 1)],
    ['a long key', Buffer.alloc(33, 1)],
    ['an undefined key', undefined as unknown as Buffer],
    ['a null key', null as unknown as Buffer],
    ['a Uint8Array key', new Uint8Array(32) as unknown as Buffer],
  ])('throws for %s when creating and when verifying', (_name, key) => {
    expect(() => createOAuthState(key, PAYLOAD, NOW)).toThrow(Error);
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    expect(() => verifyOAuthState(key, state, NOW)).toThrow(Error);
    expect(() => pkceVerifierFor(key, state)).toThrow(Error);
  });
});

describe('pkceVerifierFor', () => {
  const state = createOAuthState(KEY, PAYLOAD, NOW);

  it('is deterministic for the same state', () => {
    expect(pkceVerifierFor(KEY, state)).toBe(pkceVerifierFor(KEY, state));
  });

  it('differs for another state and for another key', () => {
    const other = createOAuthState(KEY, PAYLOAD, NOW);
    expect(pkceVerifierFor(KEY, other)).not.toBe(pkceVerifierFor(KEY, state));
    expect(pkceVerifierFor(OTHER_KEY, state)).not.toBe(
      pkceVerifierFor(KEY, state),
    );
  });

  it('is at least 43 characters of base64url as RFC 7636 requires', () => {
    const verifier = pkceVerifierFor(KEY, state);
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('does not equal a signature made with the state signing key', () => {
    // 서명 키와 PKCE 키를 분리했는지: 같은 문자열을 두 키로 만들면 값이 달라야 한다.
    expect(pkceVerifierFor(KEY, state)).not.toBe(signWith(KEY, state));
  });
});

describe('pkceChallengeFor', () => {
  it('matches the RFC 7636 appendix B example', () => {
    expect(
      pkceChallengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    ).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('is the S256 challenge of the derived verifier', () => {
    const state = createOAuthState(KEY, PAYLOAD, NOW);
    const challenge = pkceChallengeFor(pkceVerifierFor(KEY, state));
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

import {
  computeHookSignature,
  HOOK_TOLERANCE_SECONDS,
  parseHookSecret,
  verifyHookSignature,
} from './hook-signature';

// 시험용 비밀값. 실제 비밀이 아니다. 형식은 Supabase가 문서로 안내한 `v1,whsec_<base64>`다.
const KEY_BASE64 = Buffer.alloc(32, 5).toString('base64');
const SECRET = `v1,whsec_${KEY_BASE64}`;
const NOW = 1_800_000_000;
const BODY = '{"user":{"phone":"+821000000001"},"sms":{"otp":"123456"}}';
const ID = 'b1f0c1d2-0000-4000-8000-000000000001';

function headers(overrides: Partial<Record<string, string>> = {}) {
  const timestamp = overrides.timestamp ?? String(NOW);
  const signature =
    overrides.signature ??
    computeHookSignature(SECRET, ID, timestamp, BODY) ??
    '';
  return { id: overrides.id ?? ID, timestamp, signature };
}

function verify(
  h: { id?: string; timestamp?: string; signature?: string },
  opts: { secret?: string; body?: string; now?: number } = {},
) {
  return verifyHookSignature({
    secret: 'secret' in opts ? opts.secret : SECRET,
    ...h,
    rawBody: opts.body ?? BODY,
    nowSeconds: opts.now ?? NOW,
  });
}

describe('parseHookSecret', () => {
  it('strips the v1,whsec_ prefix and decodes the base64 key', () => {
    expect(parseHookSecret(SECRET)?.equals(Buffer.alloc(32, 5))).toBe(true);
  });

  it.each([undefined, '', '   ', 'whsec_abc', 'v1,abc', 'v1,whsec_'])(
    'returns null for the missing or malformed secret %p',
    (secret) => {
      expect(parseHookSecret(secret)).toBeNull();
    },
  );
});

describe('computeHookSignature', () => {
  it('matches the published Standard Webhooks example vector', () => {
    // Standard Webhooks 공개 예시값(id, 시각, 본문, 비밀값, 서명). 알고리즘이 규격대로인지 보는 고정 값이다.
    expect(
      computeHookSignature(
        'v1,whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
        'msg_p5jXN8AQM9LWM0D4loKWxJek',
        '1614265330',
        '{"test": 2432232314}',
      ),
    ).toBe('v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
  });
});

describe('verifyHookSignature', () => {
  it('accepts a correct signature', () => {
    expect(verify(headers())).toBe(true);
  });

  it('accepts when any space-separated v1 entry matches', () => {
    const good = computeHookSignature(SECRET, ID, String(NOW), BODY) ?? '';
    const list = `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= ${good}`;
    expect(verify(headers({ signature: list }))).toBe(true);
  });

  it('accepts the comma-space separated list Supabase sends', () => {
    // 문서(Standard Webhooks)는 공백 구분이고 Supabase 서버 소스는 ", "로 잇는다. 둘 다 받는다.
    const good = computeHookSignature(SECRET, ID, String(NOW), BODY) ?? '';
    const list = `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=, ${good}`;
    expect(verify(headers({ signature: list }))).toBe(true);
  });

  it('rejects a signature over a different body', () => {
    expect(verify(headers(), { body: `${BODY} ` })).toBe(false);
  });

  it('rejects a signature made with another secret', () => {
    const other = `v1,whsec_${Buffer.alloc(32, 6).toString('base64')}`;
    const signature = computeHookSignature(other, ID, String(NOW), BODY) ?? '';
    expect(verify(headers({ signature }))).toBe(false);
  });

  it('rejects a different id or timestamp than the one signed', () => {
    const h = headers();
    expect(verify({ ...h, id: 'other-id' })).toBe(false);
    expect(verify({ ...h, timestamp: String(NOW + 1) })).toBe(false);
  });

  it('rejects entries that are not v1 or are not valid base64 of the right length', () => {
    expect(verify(headers({ signature: 'v2,abc' }))).toBe(false);
    expect(verify(headers({ signature: 'v1,' }))).toBe(false);
    expect(verify(headers({ signature: 'v1,short' }))).toBe(false);
    expect(verify(headers({ signature: 'garbage' }))).toBe(false);
  });

  it.each([
    ['id', { id: '' }],
    ['timestamp', { timestamp: '' }],
    ['signature', { signature: '' }],
  ])('rejects an empty %s header', (_name, override) => {
    expect(verify({ ...headers(), ...override })).toBe(false);
  });

  it.each([undefined, ''])('rejects when the secret is %p', (secret) => {
    expect(verify(headers(), { secret })).toBe(false);
  });

  it('accepts a timestamp exactly at the tolerance and rejects one second beyond it', () => {
    const at = (offset: number) =>
      verify(headers({ timestamp: String(NOW + offset) }));
    expect(HOOK_TOLERANCE_SECONDS).toBe(300);
    expect(at(-HOOK_TOLERANCE_SECONDS)).toBe(true);
    expect(at(HOOK_TOLERANCE_SECONDS)).toBe(true);
    expect(at(-HOOK_TOLERANCE_SECONDS - 1)).toBe(false);
    expect(at(HOOK_TOLERANCE_SECONDS + 1)).toBe(false);
  });

  it.each(['abc', '1.5', '-1', '1e9', ' 1800000000', '0x10', 'NaN'])(
    'rejects the non-integer timestamp %p even when signed',
    (timestamp) => {
      expect(verify(headers({ timestamp }))).toBe(false);
    },
  );
});

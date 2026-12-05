import {
  evaluateAuthSettings,
  parseCheckEnv,
  type AuthExpectation,
} from './auth-settings-rules';

const STAGING: AuthExpectation = {
  emailEnabled: false,
  phone: true,
  kakao: true,
};
const DEV: AuthExpectation = { emailEnabled: true, phone: false, kakao: false };

function settings(external: Record<string, unknown>) {
  return {
    external,
    disable_signup: false,
    mailer_autoconfirm: false,
    phone_autoconfirm: false,
    sms_provider: 'hook',
  };
}

const ES256_KEY = { kty: 'EC', alg: 'ES256', crv: 'P-256', kid: 'k1' };
const JWKS = { keys: [ES256_KEY] };

describe('evaluateAuthSettings', () => {
  it('accepts staging settings with email off, phone and kakao on and an ES256 key', () => {
    const result = evaluateAuthSettings(
      settings({
        email: false,
        phone: true,
        kakao: true,
        anonymous_users: false,
      }),
      JWKS,
      STAGING,
    );
    expect(result).toEqual({ ok: true, problems: [] });
  });

  it('reports email login left on in production', () => {
    const result = evaluateAuthSettings(
      settings({ email: true, phone: true, kakao: true }),
      JWKS,
      STAGING,
    );
    expect(result.ok).toBe(false);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain('이메일');
  });

  it('reports a project that signs tokens without ES256', () => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: true, kakao: true }),
      { keys: [] },
      STAGING,
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('ES256');
  });

  it('allows email login in dev because the fake sign-in uses it', () => {
    const result = evaluateAuthSettings(
      settings({ email: true, phone: false, kakao: false }),
      JWKS,
      DEV,
    );
    expect(result).toEqual({ ok: true, problems: [] });
  });

  it('reports phone or kakao that differ from the expectation', () => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: false, kakao: false }),
      JWKS,
      STAGING,
    );
    expect(result.problems).toHaveLength(2);
    const dev = evaluateAuthSettings(
      settings({ email: true, phone: true, kakao: true }),
      JWKS,
      DEV,
    );
    expect(dev.problems).toHaveLength(2);
  });

  it('reports anonymous sign-ins when the field is present and on', () => {
    const result = evaluateAuthSettings(
      settings({
        email: false,
        phone: true,
        kakao: true,
        anonymous_users: true,
      }),
      JWKS,
      STAGING,
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('익명');
  });

  it('does not require the anonymous field to be present', () => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: true, kakao: true }),
      JWKS,
      STAGING,
    );
    expect(result.ok).toBe(true);
  });

  it('reports an anonymous field that is not a boolean', () => {
    const result = evaluateAuthSettings(
      settings({
        email: false,
        phone: true,
        kakao: true,
        anonymous_users: 'no',
      }),
      JWKS,
      STAGING,
    );
    expect(result.ok).toBe(false);
  });

  it('reports a provider flag that is missing from the response', () => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: true }),
      JWKS,
      STAGING,
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('kakao');
  });

  it('counts only ES256 keys, not other algorithms', () => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: true, kakao: true }),
      { keys: [{ kty: 'RSA', alg: 'RS256', kid: 'r1' }] },
      STAGING,
    );
    expect(result.ok).toBe(false);
  });

  it('accepts a P-256 key that has no alg field as ES256', () => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: true, kakao: true }),
      { keys: [{ kty: 'EC', crv: 'P-256', kid: 'k1' }] },
      STAGING,
    );
    expect(result.ok).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', 'oops'],
    ['an array', []],
    ['an empty object', {}],
    ['external not an object', { external: 'x' }],
  ])('reports problems without throwing when settings are %s', (_n, bad) => {
    const result = evaluateAuthSettings(bad, JWKS, STAGING);
    expect(result.ok).toBe(false);
    expect(result.problems.length).toBeGreaterThan(0);
  });

  it.each([
    ['null', null],
    ['a string', 'oops'],
    ['no keys field', {}],
    ['keys not an array', { keys: 'x' }],
    ['keys with non-objects', { keys: [null, 1, 'a'] }],
  ])('reports problems without throwing when jwks is %s', (_n, bad) => {
    const result = evaluateAuthSettings(
      settings({ email: false, phone: true, kakao: true }),
      bad,
      STAGING,
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('ES256');
  });
});

describe('parseCheckEnv', () => {
  const base = {
    CHECK_SUPABASE_URL: 'https://abcdefgh.supabase.co',
    CHECK_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    CHECK_EXPECT: 'staging',
  };

  it('maps dev to email on, phone off, kakao off', () => {
    const r = parseCheckEnv({ ...base, CHECK_EXPECT: 'dev' });
    expect(r).toEqual({
      ok: true,
      config: {
        baseUrl: 'https://abcdefgh.supabase.co',
        publishableKey: 'sb_publishable_example',
        expect: { emailEnabled: true, phone: false, kakao: false },
      },
    });
  });

  it.each(['staging', 'prod'])(
    'maps %s to email off, phone on, kakao on',
    (name) => {
      const r = parseCheckEnv({ ...base, CHECK_EXPECT: name });
      expect(r.ok && r.config.expect).toEqual(STAGING);
    },
  );

  it('lets phone and kakao be overridden while providers are enabled step by step', () => {
    const r = parseCheckEnv({
      ...base,
      CHECK_EXPECT_PHONE: 'false',
      CHECK_EXPECT_KAKAO: 'false',
    });
    expect(r.ok && r.config.expect).toEqual({
      emailEnabled: false,
      phone: false,
      kakao: false,
    });
  });

  it('reports missing and invalid values by name without printing values', () => {
    const r = parseCheckEnv({
      CHECK_SUPABASE_URL: 'http://not-https.example',
      CHECK_EXPECT: 'qa',
      CHECK_EXPECT_PHONE: 'maybe',
    });
    expect(r.ok).toBe(false);
    const text = !r.ok ? r.problems.join('\n') : '';
    expect(text).toContain('CHECK_SUPABASE_URL');
    expect(text).toContain('CHECK_SUPABASE_PUBLISHABLE_KEY');
    expect(text).toContain('CHECK_EXPECT');
    expect(text).toContain('CHECK_EXPECT_PHONE');
    expect(text).not.toContain('not-https.example');
    expect(text).not.toContain('maybe');
  });

  it('strips a trailing slash from the url', () => {
    const r = parseCheckEnv({
      ...base,
      CHECK_SUPABASE_URL: 'https://abcdefgh.supabase.co/',
    });
    expect(r.ok && r.config.baseUrl).toBe('https://abcdefgh.supabase.co');
  });
});

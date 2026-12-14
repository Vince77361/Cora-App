import { COLLAB_DISCLAIMER_DEFAULT } from '../common/collaboration-policy';
import { loadEnv } from './env';

const valid = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgresql://u:p@localhost:6543/db',
  DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
  SUPABASE_URL: 'https://example.supabase.co',
  PUSH_ADAPTER: 'fake',
  STORE_LINK_ADAPTER: 'fake',
};

const NEW_ADAPTERS = [
  'PAYMENT_ADAPTER',
  'PAYOUT_ADAPTER',
  'VIEW_COUNT_ADAPTER',
  'INSTAGRAM_ADAPTER',
  'OPERATOR_ALERT_ADAPTER',
  'PLACE_SEARCH_ADAPTER',
  'PLATFORM_METRICS_ADAPTER',
  'SNS_CONNECT_ADAPTER',
  'BLOG_FEED_ADAPTER',
  'YOUTUBE_STATS_ADAPTER',
  'POST_PLACE_REF_ADAPTER',
  'SMS_ADAPTER',
  'AUTH_ADMIN_ADAPTER',
] as const;

const productionBase = {
  ...valid,
  NODE_ENV: 'production',
  DEPLOY_ENV: 'production',
  SENTRY_DSN: 'https://publickey@o1.ingest.sentry.io/4500',
  PUSH_ADAPTER: 'real',
  FCM_SERVICE_ACCOUNT_JSON: '{"placeholder":true}',
  STORE_LINK_ADAPTER: 'real',
  SUPABASE_SERVICE_ROLE_KEY: 'k',
  PAYMENT_ADAPTER: 'real',
  PAYOUT_ADAPTER: 'real',
  VIEW_COUNT_ADAPTER: 'real',
  INSTAGRAM_ADAPTER: 'real',
  OPERATOR_ALERT_ADAPTER: 'real',
  PLACE_SEARCH_ADAPTER: 'real',
  PLATFORM_METRICS_ADAPTER: 'real',
  SNS_CONNECT_ADAPTER: 'real',
  BLOG_FEED_ADAPTER: 'real',
  YOUTUBE_STATS_ADAPTER: 'real',
  YOUTUBE_API_KEY: 'yt-api-key',
  POST_PLACE_REF_ADAPTER: 'real',
  SMS_ADAPTER: 'real',
  AUTH_ADMIN_ADAPTER: 'real',
  SEND_SMS_HOOK_SECRET: `v1,whsec_${Buffer.alloc(32, 4).toString('base64')}`,
  NAVER_SEARCH_CLIENT_ID: 'naver-id',
  NAVER_SEARCH_CLIENT_SECRET: 'naver-secret',
  REDIS_URL: 'redis://redis.internal:6379',
  OPERATOR_EMAIL: 'ops@example.com',
  RESEND_API_KEY: 're_test_key_0000',
  OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
  PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
  PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
  TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
  API_PUBLIC_BASE_URL: 'https://api.example.com',
  TERMS_VERSION: '2026-12-01',
  PRIVACY_VERSION: '2026-12-01',
};

describe('loadEnv', () => {
  it('accepts a valid environment without SUPABASE_JWT_SECRET', () => {
    const env = loadEnv(valid);
    expect(env.NODE_ENV).toBe('test');
    expect(env.SUPABASE_JWT_SECRET).toBeUndefined();
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => loadEnv({ ...valid, DATABASE_URL: undefined })).toThrow(
      /DATABASE_URL/,
    );
  });

  it.each(['DATABASE_URL', 'DIRECT_URL', 'SUPABASE_URL'])(
    'rejects an empty %s',
    (key) => {
      expect(() => loadEnv({ ...valid, [key]: '' })).toThrow(new RegExp(key));
    },
  );

  it('strips trailing slashes from SUPABASE_URL', () => {
    // 끝에 /가 남으면 issuer와 JWKS 주소가 어긋나 모든 토큰이 거절된다.
    const env = loadEnv({
      ...valid,
      SUPABASE_URL: 'https://example.supabase.co//',
    });
    expect(env.SUPABASE_URL).toBe('https://example.supabase.co');
  });

  describe('SUPABASE_URL scheme in deployed environments', () => {
    it.each(['staging', 'production'] as const)(
      'refuses an http SUPABASE_URL when DEPLOY_ENV=%s without echoing the value',
      (deployEnv) => {
        const secretHost = 'http://abcdefghijklmnop.supabase.co';
        let message = '';
        try {
          loadEnv({
            ...productionBase,
            DEPLOY_ENV: deployEnv,
            SUPABASE_URL: secretHost,
          });
        } catch (e) {
          message = (e as Error).message;
        }
        expect(message).toMatch(/SUPABASE_URL: DEPLOY_ENV가 있으면 https/);
        expect(message).not.toContain('abcdefghijklmnop');
      },
    );

    it.each([
      'ftp://example.supabase.co',
      'example.supabase.co',
      'https://',
      '//example.supabase.co',
      'http://localhost:54321',
    ])('refuses the non-https form %s in production', (url) => {
      expect(() => loadEnv({ ...productionBase, SUPABASE_URL: url })).toThrow(
        /SUPABASE_URL/,
      );
    });

    it('accepts an https SUPABASE_URL (even uppercase scheme) in production and staging', () => {
      expect(
        loadEnv({ ...productionBase, SUPABASE_URL: 'https://abc.supabase.co/' })
          .SUPABASE_URL,
      ).toBe('https://abc.supabase.co');
      expect(
        loadEnv({
          ...productionBase,
          DEPLOY_ENV: 'staging',
          SUPABASE_URL: 'HTTPS://abc.supabase.co',
        }).SUPABASE_URL,
      ).toBe('HTTPS://abc.supabase.co');
    });

    it('keeps today behavior when DEPLOY_ENV is absent: http and local addresses still load in development and test', () => {
      for (const nodeEnv of ['development', 'test'] as const) {
        for (const url of ['http://localhost:54321', 'http://127.0.0.1:8000']) {
          const env = loadEnv({
            ...valid,
            NODE_ENV: nodeEnv,
            SUPABASE_URL: url,
          });
          expect(env.SUPABASE_URL).toBe(url);
          expect(env.DEPLOY_ENV).toBeUndefined();
        }
      }
    });

    it('still reports a missing SUPABASE_URL once, not as an https error too', () => {
      let message = '';
      try {
        loadEnv({ ...productionBase, SUPABASE_URL: '' });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toMatch(/SUPABASE_URL/);
      expect(message).not.toMatch(/DEPLOY_ENV가 있으면 https/);
    });
  });

  it('defaults PORT to 3000', () => {
    expect(loadEnv({ ...valid, PORT: undefined }).PORT).toBe(3000);
  });

  it('converts a numeric PORT string to a number', () => {
    expect(loadEnv({ ...valid, PORT: '4100' }).PORT).toBe(4100);
  });

  it('rejects an unknown PUSH_ADAPTER', () => {
    expect(() => loadEnv({ ...valid, PUSH_ADAPTER: 'mock' })).toThrow(
      /PUSH_ADAPTER/,
    );
  });

  it.each(['STORE_LINK_ADAPTER'])(
    'keeps %s and rejects unknown or missing values',
    (key) => {
      // @Expose가 빠지면 loadEnv가 이 키를 버려 검증이 조용히 사라진다.
      expect(loadEnv({ ...valid, [key]: 'real' })[key as 'PUSH_ADAPTER']).toBe(
        'real',
      );
      expect(() => loadEnv({ ...valid, [key]: 'mock' })).toThrow(
        new RegExp(key),
      );
      expect(() => loadEnv({ ...valid, [key]: undefined })).toThrow(
        new RegExp(key),
      );
    },
  );

  it('has no CONTENT_DRAFT_ADAPTER key: the disabled AI draft port is not a fake/real switch', () => {
    // 키가 있으면 운영 가짜 검사(_ADAPTER 스캔)에 걸린다. 옛 설정에 남아 있어도 읽지 않고 무시한다.
    expect(
      loadEnv({ ...valid, CONTENT_DRAFT_ADAPTER: 'mock' }),
    ).not.toHaveProperty('CONTENT_DRAFT_ADAPTER');
    expect(loadEnv(valid)).not.toHaveProperty('CONTENT_DRAFT_ADAPTER');
  });

  it('keeps STORE_LINK_ALLOWED_HOSTS and treats a blank value as unset', () => {
    // @Expose가 빠지면 loadEnv가 이 키를 버려 허용 호스트 설정이 조용히 무시된다.
    expect(
      loadEnv({ ...valid, STORE_LINK_ALLOWED_HOSTS: 'map.naver.com,naver.me' })
        .STORE_LINK_ALLOWED_HOSTS,
    ).toBe('map.naver.com,naver.me');
    expect(
      loadEnv({ ...valid, STORE_LINK_ALLOWED_HOSTS: '' })
        .STORE_LINK_ALLOWED_HOSTS,
    ).toBeUndefined();
    expect(loadEnv(valid).STORE_LINK_ALLOWED_HOSTS).toBeUndefined();
  });

  it('allows a missing SUPABASE_SERVICE_ROLE_KEY outside production', () => {
    expect(loadEnv(valid).SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it('keeps SUPABASE_SERVICE_ROLE_KEY when it is set', () => {
    // @Expose가 빠지면 loadEnv가 이 키를 버려 Storage가 항상 키 없이 동작한다.
    expect(
      loadEnv({ ...valid, SUPABASE_SERVICE_ROLE_KEY: 'k' })
        .SUPABASE_SERVICE_ROLE_KEY,
    ).toBe('k');
  });

  it.each([undefined, ''])(
    'rejects SUPABASE_SERVICE_ROLE_KEY=%p in production',
    (value) => {
      expect(() =>
        loadEnv({
          ...valid,
          NODE_ENV: 'production',
          DEPLOY_ENV: 'staging',
          PUSH_ADAPTER: 'real',
          SUPABASE_SERVICE_ROLE_KEY: value,
        }),
      ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    },
  );

  it('ignores unrelated keys such as PATH', () => {
    expect(() => loadEnv({ ...valid, PATH: '/usr/bin' })).not.toThrow();
  });
});

describe('loadEnv payment, payout and queue settings', () => {
  it.each(NEW_ADAPTERS)(
    'defaults %s to fake outside production when missing or empty',
    (key) => {
      expect(loadEnv({ ...valid, [key]: undefined })[key]).toBe('fake');
      expect(loadEnv({ ...valid, [key]: '' })[key]).toBe('fake');
      expect(
        loadEnv({ ...valid, NODE_ENV: 'development', [key]: undefined })[key],
      ).toBe('fake');
    },
  );

  it.each(NEW_ADAPTERS)('rejects an unknown %s', (key) => {
    expect(() => loadEnv({ ...valid, [key]: 'mock' })).toThrow(new RegExp(key));
  });

  it.each(NEW_ADAPTERS)('requires %s to be given in production', (key) => {
    expect(() => loadEnv({ ...productionBase, [key]: undefined })).toThrow(
      new RegExp(key),
    );
    expect(() => loadEnv({ ...productionBase, [key]: '' })).toThrow(
      new RegExp(key),
    );
    expect(loadEnv(productionBase)[key]).toBe('real');
  });

  it('defaults BLOG_FEED_ADAPTER to fake in development', () => {
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development' }).BLOG_FEED_ADAPTER,
    ).toBe('fake');
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development', BLOG_FEED_ADAPTER: '' })
        .BLOG_FEED_ADAPTER,
    ).toBe('fake');
    // 실제 RSS는 키가 필요 없어서 real만 적어도 시작한다.
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development', BLOG_FEED_ADAPTER: 'real' })
        .BLOG_FEED_ADAPTER,
    ).toBe('real');
  });

  it('refuses an unknown BLOG_FEED_ADAPTER value', () => {
    expect(() => loadEnv({ ...valid, BLOG_FEED_ADAPTER: 'mock' })).toThrow(
      /BLOG_FEED_ADAPTER/,
    );
    expect(() =>
      loadEnv({ ...productionBase, BLOG_FEED_ADAPTER: 'Real' }),
    ).toThrow(/BLOG_FEED_ADAPTER/);
  });

  describe('YOUTUBE_STATS_ADAPTER', () => {
    it('defaults to fake in development and test', () => {
      expect(
        loadEnv({ ...valid, NODE_ENV: 'development' }).YOUTUBE_STATS_ADAPTER,
      ).toBe('fake');
      expect(
        loadEnv({ ...valid, YOUTUBE_STATS_ADAPTER: '' }).YOUTUBE_STATS_ADAPTER,
      ).toBe('fake');
    });

    it('refuses an unknown value', () => {
      expect(() =>
        loadEnv({ ...valid, YOUTUBE_STATS_ADAPTER: 'mock' }),
      ).toThrow(/YOUTUBE_STATS_ADAPTER/);
    });

    it('refuses real without YOUTUBE_API_KEY and never repeats a key', () => {
      expect(() =>
        loadEnv({ ...valid, YOUTUBE_STATS_ADAPTER: 'real' }),
      ).toThrow(/YOUTUBE_API_KEY/);
      expect(() =>
        loadEnv({
          ...valid,
          YOUTUBE_STATS_ADAPTER: 'real',
          YOUTUBE_API_KEY: '',
        }),
      ).toThrow(/YOUTUBE_API_KEY/);
      expect(() =>
        loadEnv({ ...productionBase, YOUTUBE_API_KEY: undefined }),
      ).toThrow(/YOUTUBE_API_KEY/);
      const env = loadEnv({
        ...valid,
        YOUTUBE_STATS_ADAPTER: 'real',
        YOUTUBE_API_KEY: 'yt-api-key',
      });
      expect(env.YOUTUBE_STATS_ADAPTER).toBe('real');
    });

    it('does not need a key while the adapter is fake', () => {
      expect(() =>
        loadEnv({ ...valid, YOUTUBE_STATS_ADAPTER: 'fake' }),
      ).not.toThrow();
    });
  });

  it('defaults POST_PLACE_REF_ADAPTER to fake in development and refuses an unknown value', () => {
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development' }).POST_PLACE_REF_ADAPTER,
    ).toBe('fake');
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development', POST_PLACE_REF_ADAPTER: '' })
        .POST_PLACE_REF_ADAPTER,
    ).toBe('fake');
    expect(() => loadEnv({ ...valid, POST_PLACE_REF_ADAPTER: 'mock' })).toThrow(
      /POST_PLACE_REF_ADAPTER/,
    );
  });

  it('keeps the production fixture itself valid', () => {
    expect(() => loadEnv(productionBase)).not.toThrow();
  });

  it('defaults REDIS_URL to the local redis outside production', () => {
    expect(loadEnv(valid).REDIS_URL).toBe('redis://127.0.0.1:6379');
    expect(loadEnv({ ...valid, REDIS_URL: '' }).REDIS_URL).toBe(
      'redis://127.0.0.1:6379',
    );
    expect(loadEnv({ ...valid, REDIS_URL: 'redis://h:1' }).REDIS_URL).toBe(
      'redis://h:1',
    );
  });

  it('requires REDIS_URL in production', () => {
    expect(() => loadEnv({ ...productionBase, REDIS_URL: undefined })).toThrow(
      /REDIS_URL/,
    );
  });

  it.each([
    'PAYOUT_ACCOUNT_KEY',
    'PAYMENT_WEBHOOK_SECRET',
    'OPERATOR_EMAIL',
    'TRACKING_FINGERPRINT_KEY',
    'API_PUBLIC_BASE_URL',
  ])(
    'allows %s to be missing outside production and requires it in production',
    (key) => {
      expect(loadEnv(valid)[key as 'OPERATOR_EMAIL']).toBeUndefined();
      expect(() => loadEnv({ ...productionBase, [key]: undefined })).toThrow(
        new RegExp(key),
      );
    },
  );

  it('does not repeat the API_PUBLIC_BASE_URL value in the error when production lacks it', () => {
    expect(() =>
      loadEnv({ ...productionBase, API_PUBLIC_BASE_URL: '' }),
    ).toThrow(/API_PUBLIC_BASE_URL/);
    try {
      loadEnv({ ...productionBase, API_PUBLIC_BASE_URL: undefined });
    } catch (error) {
      expect(String(error)).not.toContain('api.example.com');
    }
  });

  it.each([
    'api.example.com',
    'http://api.example.com',
    'https://api.example.com/',
    'https://api.example.com//',
    'https://',
    'https://api example.com',
    'ftp://api.example.com',
  ])(
    'rejects API_PUBLIC_BASE_URL %p in production and when given elsewhere',
    (value) => {
      expect(() =>
        loadEnv({ ...productionBase, API_PUBLIC_BASE_URL: value }),
      ).toThrow(/API_PUBLIC_BASE_URL/);
      expect(() => loadEnv({ ...valid, API_PUBLIC_BASE_URL: value })).toThrow(
        /API_PUBLIC_BASE_URL/,
      );
    },
  );

  it('accepts an https API_PUBLIC_BASE_URL without a trailing slash, with or without a path', () => {
    for (const value of [
      'https://api.example.com',
      'https://api.example.com:8443',
      'https://example.com/api',
    ]) {
      expect(
        loadEnv({ ...productionBase, API_PUBLIC_BASE_URL: value })
          .API_PUBLIC_BASE_URL,
      ).toBe(value);
    }
  });

  it('rejects a too short TRACKING_FINGERPRINT_KEY in production and when given elsewhere', () => {
    expect(() =>
      loadEnv({ ...productionBase, TRACKING_FINGERPRINT_KEY: 'short' }),
    ).toThrow(/TRACKING_FINGERPRINT_KEY/);
    expect(() =>
      loadEnv({ ...valid, TRACKING_FINGERPRINT_KEY: 'short' }),
    ).toThrow(/TRACKING_FINGERPRINT_KEY/);
    expect(
      loadEnv({ ...valid, TRACKING_FINGERPRINT_KEY: 't'.repeat(32) })
        .TRACKING_FINGERPRINT_KEY,
    ).toBe('t'.repeat(32));
  });

  it.each([
    'short',
    Buffer.alloc(16, 1).toString('base64'),
    'not base64 at all!!',
  ])(
    'rejects a PAYOUT_ACCOUNT_KEY that is not 32 bytes of base64 (%s)',
    (v) => {
      expect(() => loadEnv({ ...valid, PAYOUT_ACCOUNT_KEY: v })).toThrow(
        /PAYOUT_ACCOUNT_KEY/,
      );
      expect(() =>
        loadEnv({ ...productionBase, PAYOUT_ACCOUNT_KEY: v }),
      ).toThrow(/PAYOUT_ACCOUNT_KEY/);
    },
  );

  it('accepts a 32 byte base64 PAYOUT_ACCOUNT_KEY', () => {
    const key = Buffer.alloc(32, 3).toString('base64');
    expect(
      loadEnv({ ...valid, PAYOUT_ACCOUNT_KEY: key }).PAYOUT_ACCOUNT_KEY,
    ).toBe(key);
  });

  it('rejects a short PAYMENT_WEBHOOK_SECRET in production', () => {
    expect(() =>
      loadEnv({ ...productionBase, PAYMENT_WEBHOOK_SECRET: 'short' }),
    ).toThrow(/PAYMENT_WEBHOOK_SECRET/);
  });

  // 소유자의 .env에 브랜드 계약 수수료 줄이 남아 있어도(값이 비었거나 범위를 벗어나도) 서버가 시작을 거부하지 않아야 한다.
  it('ignores a leftover FEE_RATE_BRAND_CONTRACT line', () => {
    for (const value of ['15', '', '101']) {
      for (const base of [valid, productionBase]) {
        const env = loadEnv({ ...base, FEE_RATE_BRAND_CONTRACT: value });
        expect(env).not.toHaveProperty('FEE_RATE_BRAND_CONTRACT');
        expect(env.FEE_RATE_STORE_OFFER).toBe(10);
      }
    }
  });

  it.each(['FEE_RATE_STORE_OFFER', 'FEE_RATE_BID'])(
    'defaults %s to 10 and accepts only integers from 0 to 100',
    (key) => {
      const k = key as 'FEE_RATE_BID';
      expect(loadEnv(valid)[k]).toBe(10);
      // 빈 값은 0%가 아니라 없는 값으로 본다.
      expect(loadEnv({ ...valid, [key]: '' })[k]).toBe(10);
      expect(loadEnv({ ...productionBase, [key]: '' })[k]).toBe(10);
      expect(loadEnv({ ...valid, [key]: '15' })[k]).toBe(15);
      expect(loadEnv({ ...valid, [key]: '0' })[k]).toBe(0);
      expect(() => loadEnv({ ...valid, [key]: '101' })).toThrow(
        new RegExp(key),
      );
      expect(() => loadEnv({ ...valid, [key]: '-1' })).toThrow(new RegExp(key));
      expect(() => loadEnv({ ...valid, [key]: '7.5' })).toThrow(
        new RegExp(key),
      );
    },
  );

  it('accepts JOBS_WORKER on or off and treats blank as unset', () => {
    expect(loadEnv(valid).JOBS_WORKER).toBeUndefined();
    expect(loadEnv({ ...valid, JOBS_WORKER: '' }).JOBS_WORKER).toBeUndefined();
    expect(loadEnv({ ...valid, JOBS_WORKER: 'off' }).JOBS_WORKER).toBe('off');
    expect(() => loadEnv({ ...valid, JOBS_WORKER: 'maybe' })).toThrow(
      /JOBS_WORKER/,
    );
  });

  it('defaults FAKE_CLOCK_OFFSET_DAYS to 0 and parses an integer', () => {
    expect(loadEnv(valid).FAKE_CLOCK_OFFSET_DAYS).toBe(0);
    expect(
      loadEnv({ ...valid, FAKE_CLOCK_OFFSET_DAYS: '' }).FAKE_CLOCK_OFFSET_DAYS,
    ).toBe(0);
    expect(
      loadEnv({ ...productionBase, FAKE_CLOCK_OFFSET_DAYS: '' })
        .FAKE_CLOCK_OFFSET_DAYS,
    ).toBe(0);
    expect(
      loadEnv({ ...valid, FAKE_CLOCK_OFFSET_DAYS: '5' }).FAKE_CLOCK_OFFSET_DAYS,
    ).toBe(5);
    expect(() => loadEnv({ ...valid, FAKE_CLOCK_OFFSET_DAYS: '1.5' })).toThrow(
      /FAKE_CLOCK_OFFSET_DAYS/,
    );
  });

  it('refuses to start in production with a non-zero FAKE_CLOCK_OFFSET_DAYS', () => {
    expect(() =>
      loadEnv({ ...productionBase, FAKE_CLOCK_OFFSET_DAYS: '3' }),
    ).toThrow(/FAKE_CLOCK_OFFSET_DAYS/);
    expect(
      loadEnv({ ...productionBase, FAKE_CLOCK_OFFSET_DAYS: '0' })
        .FAKE_CLOCK_OFFSET_DAYS,
    ).toBe(0);
  });

  it('defaults the proxy hop count and rate limits and validates them', () => {
    const env = loadEnv(valid);
    expect(env.TRUST_PROXY_HOPS).toBe(0);
    expect(env.RATE_LIMIT_IP_PER_MIN).toBe(600);
    expect(env.RATE_LIMIT_USER_PER_MIN).toBe(120);
    // 빈 값은 0이 아니라 없는 값으로 본다(0이면 모든 요청이 막힌다).
    const blank = loadEnv({
      ...valid,
      TRUST_PROXY_HOPS: '',
      RATE_LIMIT_IP_PER_MIN: '',
      RATE_LIMIT_USER_PER_MIN: '',
    });
    expect(blank.RATE_LIMIT_IP_PER_MIN).toBe(600);
    expect(blank.RATE_LIMIT_USER_PER_MIN).toBe(120);
    expect(loadEnv({ ...valid, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS).toBe(
      1,
    );
    expect(() => loadEnv({ ...valid, RATE_LIMIT_IP_PER_MIN: '0' })).toThrow(
      /RATE_LIMIT_IP_PER_MIN/,
    );
    expect(() => loadEnv({ ...valid, TRUST_PROXY_HOPS: '-1' })).toThrow(
      /TRUST_PROXY_HOPS/,
    );
  });
});

describe('loadEnv naver place search settings', () => {
  it('requires naver search keys in production when the place search adapter is real', () => {
    for (const key of [
      'NAVER_SEARCH_CLIENT_ID',
      'NAVER_SEARCH_CLIENT_SECRET',
    ]) {
      expect(() => loadEnv({ ...productionBase, [key]: undefined })).toThrow(
        new RegExp(key),
      );
      expect(() => loadEnv({ ...productionBase, [key]: '' })).toThrow(
        new RegExp(key),
      );
    }
    expect(() => loadEnv(productionBase)).not.toThrow();
  });

  it('does not require naver search keys outside production, even with the real adapter', () => {
    const env = loadEnv({ ...valid, PLACE_SEARCH_ADAPTER: 'real' });
    expect(env.PLACE_SEARCH_ADAPTER).toBe('real');
    expect(env.NAVER_SEARCH_CLIENT_ID).toBeUndefined();
    expect(env.NAVER_SEARCH_CLIENT_SECRET).toBeUndefined();
  });

  it('keeps the naver search keys when they are set', () => {
    // @Expose가 빠지면 loadEnv가 이 키를 버려 키가 항상 비어 있게 된다.
    const env = loadEnv({
      ...valid,
      NAVER_SEARCH_CLIENT_ID: 'id',
      NAVER_SEARCH_CLIENT_SECRET: 'secret',
    });
    expect(env.NAVER_SEARCH_CLIENT_ID).toBe('id');
    expect(env.NAVER_SEARCH_CLIENT_SECRET).toBe('secret');
  });

  it('defaults NAVER_SEARCH_API to openapi and accepts only openapi or apihub', () => {
    expect(loadEnv(valid).NAVER_SEARCH_API).toBe('openapi');
    expect(loadEnv({ ...valid, NAVER_SEARCH_API: '' }).NAVER_SEARCH_API).toBe(
      'openapi',
    );
    expect(
      loadEnv({ ...valid, NAVER_SEARCH_API: 'apihub' }).NAVER_SEARCH_API,
    ).toBe('apihub');
    expect(() => loadEnv({ ...valid, NAVER_SEARCH_API: 'other' })).toThrow(
      /NAVER_SEARCH_API/,
    );
  });

  it('does not put the key values into the validation error', () => {
    // 잘못된 설정 오류 메시지가 로그로 나가므로 값이 섞이면 안 된다.
    const run = () =>
      loadEnv({
        ...productionBase,
        NAVER_SEARCH_API: 'bogus',
        NAVER_SEARCH_CLIENT_SECRET: 'super-secret-value',
      });
    expect(run).toThrow(/NAVER_SEARCH_API/);
    try {
      run();
    } catch (e) {
      expect((e as Error).message).not.toContain('super-secret-value');
    }
  });
});

describe('loadEnv sns metrics settings', () => {
  const snsKey = Buffer.alloc(32, 4).toString('base64');
  // 틱톡·스레드는 실제 구현이 없어 real과 함께 켜면 시작을 거부한다. 이 묶음의 시험은 켠 플랫폼 자체를 보므로 fake로 둔다.
  const productionFakeSns = {
    ...productionBase,
    PLATFORM_METRICS_ADAPTER: 'fake',
    SNS_CONNECT_ADAPTER: 'fake',
  };

  it('rejects the same SNS_TOKEN_KEY and PAYOUT_ACCOUNT_KEY in production', () => {
    expect(() =>
      loadEnv({
        ...productionFakeSns,
        SNS_PLATFORMS_ENABLED: 'TIKTOK',
        SNS_TOKEN_KEY: productionBase.PAYOUT_ACCOUNT_KEY,
      }),
    ).toThrow('SNS_TOKEN_KEY는 PAYOUT_ACCOUNT_KEY와 다른 값이어야 해요.');
  });

  it('allows the same keys in development', () => {
    const same = Buffer.alloc(32, 9).toString('base64');
    expect(
      loadEnv({ ...valid, PAYOUT_ACCOUNT_KEY: same, SNS_TOKEN_KEY: same })
        .SNS_TOKEN_KEY,
    ).toBe(same);
  });

  it('defaults SNS_PLATFORMS_ENABLED to INSTAGRAM outside production when the key is unset', () => {
    expect(loadEnv(valid).SNS_PLATFORMS_ENABLED).toEqual(['INSTAGRAM']);
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development' }).SNS_PLATFORMS_ENABLED,
    ).toEqual(['INSTAGRAM']);
    // 운영·스테이징은 명시해야 한다: 비어 있으면 모두 꺼진 채로 시작한다.
    expect(loadEnv(productionBase).SNS_PLATFORMS_ENABLED).toEqual([]);
  });

  it('keeps an explicitly empty or listed value as given', () => {
    // 비워서 일부러 닫는 시험·환경을 지킨다: 빈 문자열은 기본값이 아니라 빈 목록이다.
    expect(
      loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: '' }).SNS_PLATFORMS_ENABLED,
    ).toEqual([]);
    expect(
      loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: ' ' }).SNS_PLATFORMS_ENABLED,
    ).toEqual([]);
    expect(
      loadEnv({ ...productionBase, SNS_PLATFORMS_ENABLED: ' ' })
        .SNS_PLATFORMS_ENABLED,
    ).toEqual([]);
    expect(
      loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: 'THREADS' })
        .SNS_PLATFORMS_ENABLED,
    ).toEqual(['THREADS']);
  });

  it('parses SNS_PLATFORMS_ENABLED with trimming and without duplicates', () => {
    // @Expose가 빠지면 loadEnv가 이 키를 버려 켜 둔 플랫폼이 항상 비어 있게 된다.
    expect(
      loadEnv({
        ...valid,
        SNS_PLATFORMS_ENABLED: ' TIKTOK , THREADS,TIKTOK ',
      }).SNS_PLATFORMS_ENABLED,
    ).toEqual(['TIKTOK', 'THREADS']);
  });

  it('refuses to start when SNS_PLATFORMS_ENABLED names something that is not a platform', () => {
    expect(() =>
      loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: 'TIKTOK,MYSPACE' }),
    ).toThrow(/SNS_PLATFORMS_ENABLED/);
    expect(() =>
      loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: 'tiktok' }),
    ).toThrow(/SNS_PLATFORMS_ENABLED/);
  });

  it('does not put the offending value into the validation error', () => {
    try {
      loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: 'TIKTOK,super-secret-name' });
      throw new Error('expected loadEnv to throw');
    } catch (e) {
      expect((e as Error).message).toMatch(/SNS_PLATFORMS_ENABLED/);
      expect((e as Error).message).not.toContain('super-secret-name');
    }
  });

  it('allows SNS_TOKEN_KEY to be missing outside production', () => {
    expect(loadEnv(valid).SNS_TOKEN_KEY).toBeUndefined();
    expect(loadEnv({ ...valid, SNS_TOKEN_KEY: '' }).SNS_TOKEN_KEY).toBe('');
    expect(
      loadEnv({
        ...valid,
        SNS_PLATFORMS_ENABLED: 'TIKTOK',
        SNS_TOKEN_KEY: undefined,
      }).SNS_TOKEN_KEY,
    ).toBeUndefined();
  });

  it('keeps SNS_TOKEN_KEY when it is a 32 byte base64 value', () => {
    expect(loadEnv({ ...valid, SNS_TOKEN_KEY: snsKey }).SNS_TOKEN_KEY).toBe(
      snsKey,
    );
  });

  it.each([
    'short',
    Buffer.alloc(16, 1).toString('base64'),
    'not base64 at all!!',
  ])('rejects an SNS_TOKEN_KEY that is not 32 bytes of base64 (%s)', (v) => {
    expect(() => loadEnv({ ...valid, SNS_TOKEN_KEY: v })).toThrow(
      /SNS_TOKEN_KEY/,
    );
    expect(() => loadEnv({ ...productionBase, SNS_TOKEN_KEY: v })).toThrow(
      /SNS_TOKEN_KEY/,
    );
  });

  it('does not put the SNS_TOKEN_KEY value into the validation error', () => {
    try {
      loadEnv({ ...valid, SNS_TOKEN_KEY: 'super-secret-key-value' });
      throw new Error('expected loadEnv to throw');
    } catch (e) {
      expect((e as Error).message).not.toContain('super-secret-key-value');
    }
  });

  it('requires SNS_TOKEN_KEY in production only when a platform is enabled', () => {
    expect(() => loadEnv(productionBase)).not.toThrow();
    expect(() =>
      loadEnv({ ...productionFakeSns, SNS_PLATFORMS_ENABLED: 'TIKTOK' }),
    ).toThrow(/SNS_TOKEN_KEY/);
    expect(() =>
      loadEnv({
        ...productionFakeSns,
        SNS_PLATFORMS_ENABLED: 'TIKTOK',
        SNS_TOKEN_KEY: '',
      }),
    ).toThrow(/SNS_TOKEN_KEY/);
    expect(
      loadEnv({
        ...productionFakeSns,
        SNS_PLATFORMS_ENABLED: 'TIKTOK',
        SNS_TOKEN_KEY: snsKey,
      }).SNS_TOKEN_KEY,
    ).toBe(snsKey);
  });

  describe('real instagram settings', () => {
    const instagramReal = {
      ...productionBase,
      SNS_PLATFORMS_ENABLED: 'INSTAGRAM',
      SNS_TOKEN_KEY: snsKey,
      INSTAGRAM_APP_ID: 'ig-app-id',
      INSTAGRAM_APP_SECRET: 'ig-app-secret',
      SNS_OAUTH_REDIRECT_BASE_URL: 'https://api.example.com',
      API_PUBLIC_BASE_URL: 'https://api.example.com',
    };

    it('accepts production real SNS adapters when every instagram key is present', () => {
      const env = loadEnv(instagramReal);
      expect(env.INSTAGRAM_APP_ID).toBe('ig-app-id');
      expect(env.INSTAGRAM_APP_SECRET).toBe('ig-app-secret');
      expect(env.SNS_OAUTH_REDIRECT_BASE_URL).toBe('https://api.example.com');
    });

    it('refuses production real SNS adapters without INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET, https SNS_OAUTH_REDIRECT_BASE_URL, SNS_TOKEN_KEY or API_PUBLIC_BASE_URL when INSTAGRAM is enabled', () => {
      for (const key of [
        'INSTAGRAM_APP_ID',
        'INSTAGRAM_APP_SECRET',
        'SNS_OAUTH_REDIRECT_BASE_URL',
        'SNS_TOKEN_KEY',
        'API_PUBLIC_BASE_URL',
      ]) {
        for (const blank of [undefined, '']) {
          expect(() => loadEnv({ ...instagramReal, [key]: blank })).toThrow(
            new RegExp(key),
          );
        }
      }
    });

    it('refuses production real SNS adapters with a non-https SNS_OAUTH_REDIRECT_BASE_URL', () => {
      expect(() =>
        loadEnv({
          ...instagramReal,
          SNS_OAUTH_REDIRECT_BASE_URL: 'http://api.example.com',
        }),
      ).toThrow(/SNS_OAUTH_REDIRECT_BASE_URL/);
    });

    it('asks for the instagram keys when only one of the two SNS adapters is real', () => {
      for (const fakeKey of [
        'PLATFORM_METRICS_ADAPTER',
        'SNS_CONNECT_ADAPTER',
      ]) {
        expect(() =>
          loadEnv({
            ...instagramReal,
            [fakeKey]: 'fake',
            INSTAGRAM_APP_ID: undefined,
          }),
        ).toThrow(/INSTAGRAM_APP_ID/);
      }
    });

    it('does not ask for the instagram keys when both SNS adapters are fake or INSTAGRAM is not enabled', () => {
      expect(() =>
        loadEnv({
          ...instagramReal,
          PLATFORM_METRICS_ADAPTER: 'fake',
          SNS_CONNECT_ADAPTER: 'fake',
          INSTAGRAM_APP_ID: undefined,
          INSTAGRAM_APP_SECRET: undefined,
        }),
      ).not.toThrow();
      expect(() =>
        loadEnv({
          ...productionBase,
          SNS_PLATFORMS_ENABLED: '',
          INSTAGRAM_APP_ID: undefined,
        }),
      ).not.toThrow();
    });

    it('does not put the instagram key values into the validation error', () => {
      try {
        loadEnv({
          ...instagramReal,
          INSTAGRAM_APP_SECRET: 'super-secret-ig',
          SNS_OAUTH_REDIRECT_BASE_URL: 'http://super-secret-host.example',
          API_PUBLIC_BASE_URL: undefined,
        });
        throw new Error('expected loadEnv to throw');
      } catch (e) {
        const message = (e as Error).message;
        expect(message).toMatch(/SNS_OAUTH_REDIRECT_BASE_URL/);
        expect(message).not.toContain('super-secret-ig');
        expect(message).not.toContain('super-secret-host');
      }
    });

    it.each(['TIKTOK', 'THREADS', 'INSTAGRAM,TIKTOK'])(
      'refuses real SNS adapters when TIKTOK or THREADS is enabled (%s)',
      (enabled) => {
        for (const realKey of [
          'PLATFORM_METRICS_ADAPTER',
          'SNS_CONNECT_ADAPTER',
        ]) {
          expect(() =>
            loadEnv({
              ...valid,
              [realKey]: 'real',
              SNS_PLATFORMS_ENABLED: enabled,
            }),
          ).toThrow(/SNS_PLATFORMS_ENABLED/);
        }
        expect(() =>
          loadEnv({
            ...instagramReal,
            SNS_PLATFORMS_ENABLED: enabled,
          }),
        ).toThrow(/SNS_PLATFORMS_ENABLED/);
      },
    );

    it('allows TIKTOK or THREADS while both SNS adapters are fake', () => {
      expect(
        loadEnv({ ...valid, SNS_PLATFORMS_ENABLED: 'TIKTOK,THREADS' })
          .SNS_PLATFORMS_ENABLED,
      ).toEqual(['TIKTOK', 'THREADS']);
    });
  });
});

describe('loadEnv delivery confirmation', () => {
  it('turns delivery confirmation on by default and reads true or false text', () => {
    expect(loadEnv(valid).DELIVERY_CONFIRMATION_ENABLED).toBe(true);
    expect(
      loadEnv({ ...valid, DELIVERY_CONFIRMATION_ENABLED: '' })
        .DELIVERY_CONFIRMATION_ENABLED,
    ).toBe(true);
    expect(
      loadEnv({ ...valid, DELIVERY_CONFIRMATION_ENABLED: 'true' })
        .DELIVERY_CONFIRMATION_ENABLED,
    ).toBe(true);
    // 글자 'false'를 Boolean()으로 바꾸면 참이 되므로 따로 읽는다.
    expect(
      loadEnv({ ...valid, DELIVERY_CONFIRMATION_ENABLED: 'false' })
        .DELIVERY_CONFIRMATION_ENABLED,
    ).toBe(false);
    expect(() =>
      loadEnv({ ...valid, DELIVERY_CONFIRMATION_ENABLED: 'maybe' }),
    ).toThrow(/DELIVERY_CONFIRMATION_ENABLED/);
  });
});

describe('loadEnv collaboration disclaimer', () => {
  it('falls back to the default disclaimer when it is missing or blank and trims a given one', () => {
    expect(loadEnv(valid).COLLAB_DISCLAIMER_TEXT).toBe(
      COLLAB_DISCLAIMER_DEFAULT,
    );
    expect(
      loadEnv({ ...valid, COLLAB_DISCLAIMER_TEXT: '' }).COLLAB_DISCLAIMER_TEXT,
    ).toBe(COLLAB_DISCLAIMER_DEFAULT);
    expect(
      loadEnv({ ...valid, COLLAB_DISCLAIMER_TEXT: '   ' })
        .COLLAB_DISCLAIMER_TEXT,
    ).toBe(COLLAB_DISCLAIMER_DEFAULT);
    expect(
      loadEnv({ ...valid, COLLAB_DISCLAIMER_TEXT: '  다른 문구예요. ' })
        .COLLAB_DISCLAIMER_TEXT,
    ).toBe('다른 문구예요.');
  });
});

describe('loadEnv admin web', () => {
  const totpKey = Buffer.alloc(32, 7).toString('base64');
  const adminOnInProduction = {
    ...productionBase,
    ADMIN_WEB_ENABLED: 'on',
    ADMIN_WEB_ALLOWED_IPS: '203.0.113.0/24',
    ADMIN_TOTP_KEY: totpKey,
  };

  it('defaults the admin web to off', () => {
    expect(loadEnv(valid).ADMIN_WEB_ENABLED).toBe('off');
    expect(loadEnv({ ...valid, ADMIN_WEB_ENABLED: '' }).ADMIN_WEB_ENABLED).toBe(
      'off',
    );
    expect(loadEnv(productionBase).ADMIN_WEB_ENABLED).toBe('off');
    expect(
      loadEnv({ ...valid, ADMIN_WEB_ENABLED: 'on' }).ADMIN_WEB_ENABLED,
    ).toBe('on');
    expect(() => loadEnv({ ...valid, ADMIN_WEB_ENABLED: 'true' })).toThrow(
      /ADMIN_WEB_ENABLED/,
    );
  });

  it('refuses to start in production when the admin web is on without an IP list', () => {
    expect(loadEnv(adminOnInProduction).ADMIN_WEB_ALLOWED_IPS).toBe(
      '203.0.113.0/24',
    );
    for (const ips of [undefined, '', '   ']) {
      expect(() =>
        loadEnv({ ...adminOnInProduction, ADMIN_WEB_ALLOWED_IPS: ips }),
      ).toThrow(/ADMIN_WEB_ALLOWED_IPS/);
    }
    // 모두 허용은 *를 직접 적었을 때만 통과한다.
    expect(
      loadEnv({ ...adminOnInProduction, ADMIN_WEB_ALLOWED_IPS: '*' })
        .ADMIN_WEB_ALLOWED_IPS,
    ).toBe('*');
    // 꺼져 있거나 개발이면 목록이 없어도 시작한다.
    expect(() =>
      loadEnv({
        ...adminOnInProduction,
        ADMIN_WEB_ENABLED: 'off',
        ADMIN_WEB_ALLOWED_IPS: undefined,
      }),
    ).not.toThrow();
    expect(() => loadEnv({ ...valid, ADMIN_WEB_ENABLED: 'on' })).not.toThrow();
  });

  it('refuses to start in production when the admin web is on without a TOTP key', () => {
    for (const key of [undefined, '']) {
      expect(() =>
        loadEnv({ ...adminOnInProduction, ADMIN_TOTP_KEY: key }),
      ).toThrow(/ADMIN_TOTP_KEY/);
    }
    expect(loadEnv(adminOnInProduction).ADMIN_TOTP_KEY).toBe(totpKey);
    expect(() =>
      loadEnv({
        ...adminOnInProduction,
        ADMIN_WEB_ENABLED: 'off',
        ADMIN_TOTP_KEY: undefined,
      }),
    ).not.toThrow();
  });

  it('rejects a TOTP key that is not 32 bytes of base64', () => {
    for (const bad of [
      'short',
      Buffer.alloc(16, 1).toString('base64'),
      'not base64 at all!!',
    ]) {
      expect(() => loadEnv({ ...valid, ADMIN_TOTP_KEY: bad })).toThrow(
        /ADMIN_TOTP_KEY/,
      );
      expect(() =>
        loadEnv({ ...adminOnInProduction, ADMIN_TOTP_KEY: bad }),
      ).toThrow(/ADMIN_TOTP_KEY/);
    }
    // 키 값이 오류 문구에 새지 않아야 한다.
    try {
      loadEnv({ ...valid, ADMIN_TOTP_KEY: 'super-secret-totp-key' });
      throw new Error('expected loadEnv to throw');
    } catch (e) {
      expect((e as Error).message).toMatch(/ADMIN_TOTP_KEY/);
      expect((e as Error).message).not.toContain('super-secret-totp-key');
    }
    expect(loadEnv({ ...valid, ADMIN_TOTP_KEY: totpKey }).ADMIN_TOTP_KEY).toBe(
      totpKey,
    );
  });
});

describe('loadEnv push settings', () => {
  it('requires FCM_SERVICE_ACCOUNT_JSON when PUSH_ADAPTER is real, without echoing the value', () => {
    expect(() =>
      loadEnv({ ...valid, PUSH_ADAPTER: 'real', FCM_SERVICE_ACCOUNT_JSON: '' }),
    ).toThrow(/FCM_SERVICE_ACCOUNT_JSON/);
    expect(() => loadEnv({ ...valid, PUSH_ADAPTER: 'real' })).toThrow(
      /FCM_SERVICE_ACCOUNT_JSON/,
    );
    expect(() =>
      loadEnv({ ...productionBase, FCM_SERVICE_ACCOUNT_JSON: undefined }),
    ).toThrow(/FCM_SERVICE_ACCOUNT_JSON/);
  });

  it('starts without FCM_SERVICE_ACCOUNT_JSON while PUSH_ADAPTER is fake', () => {
    expect(loadEnv(valid).FCM_SERVICE_ACCOUNT_JSON).toBeUndefined();
  });

  it('keeps FCM_SERVICE_ACCOUNT_JSON when it is set', () => {
    expect(
      loadEnv({
        ...valid,
        PUSH_ADAPTER: 'real',
        FCM_SERVICE_ACCOUNT_JSON: '{"a":1}',
      }).FCM_SERVICE_ACCOUNT_JSON,
    ).toBe('{"a":1}');
  });
});

describe('loadEnv operator alert settings', () => {
  it.each(['RESEND_API_KEY', 'OPERATOR_ALERT_FROM', 'OPERATOR_EMAIL'])(
    'requires %s when OPERATOR_ALERT_ADAPTER is real, even outside production, without echoing values',
    (key) => {
      const real = {
        ...valid,
        OPERATOR_ALERT_ADAPTER: 'real',
        RESEND_API_KEY: 're_test_key_0000',
        OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
        OPERATOR_EMAIL: 'ops@example.com',
      };
      expect(() => loadEnv(real)).not.toThrow();
      expect(() => loadEnv({ ...real, [key]: '' })).toThrow(new RegExp(key));
      expect(() => loadEnv({ ...real, [key]: undefined })).toThrow(
        new RegExp(key),
      );
    },
  );

  it('starts without the mail settings while OPERATOR_ALERT_ADAPTER is fake', () => {
    const env = loadEnv(valid);
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.OPERATOR_ALERT_FROM).toBeUndefined();
  });

  it('requires the mail settings in production', () => {
    expect(() =>
      loadEnv({ ...productionBase, RESEND_API_KEY: undefined }),
    ).toThrow(/RESEND_API_KEY/);
    expect(() =>
      loadEnv({ ...productionBase, OPERATOR_ALERT_FROM: undefined }),
    ).toThrow(/OPERATOR_ALERT_FROM/);
  });
});

describe('loadEnv SMS hook settings', () => {
  it('requires SEND_SMS_HOOK_SECRET when SMS_ADAPTER is real', () => {
    expect(() =>
      loadEnv({ ...valid, SMS_ADAPTER: 'real', SEND_SMS_HOOK_SECRET: '' }),
    ).toThrow(/SEND_SMS_HOOK_SECRET/);
    expect(() =>
      loadEnv({
        ...valid,
        SMS_ADAPTER: 'real',
        SEND_SMS_HOOK_SECRET: undefined,
      }),
    ).toThrow(/SEND_SMS_HOOK_SECRET/);
    expect(() =>
      loadEnv({ ...productionBase, SEND_SMS_HOOK_SECRET: undefined }),
    ).toThrow(/SEND_SMS_HOOK_SECRET/);
  });

  it('starts without SEND_SMS_HOOK_SECRET while SMS_ADAPTER is fake', () => {
    expect(loadEnv(valid).SEND_SMS_HOOK_SECRET).toBeUndefined();
  });

  it('keeps SEND_SMS_HOOK_SECRET when it is set', () => {
    // @Expose가 빠지면 loadEnv가 이 키를 버려 훅이 모든 요청을 거절한다.
    expect(
      loadEnv({ ...valid, SEND_SMS_HOOK_SECRET: 'v1,whsec_abc' })
        .SEND_SMS_HOOK_SECRET,
    ).toBe('v1,whsec_abc');
  });
});

describe('loadEnv consent versions', () => {
  it('falls back to development defaults outside production and keeps given versions', () => {
    const env = loadEnv(valid);
    expect(env.TERMS_VERSION).toBe('dev-1');
    expect(env.PRIVACY_VERSION).toBe('dev-1');
    const given = loadEnv({
      ...valid,
      TERMS_VERSION: '2026-12-01',
      PRIVACY_VERSION: '2026-12-02',
    });
    expect(given.TERMS_VERSION).toBe('2026-12-01');
    expect(given.PRIVACY_VERSION).toBe('2026-12-02');
  });

  it('refuses to start in production without the document versions', () => {
    expect(() => loadEnv({ ...productionBase, TERMS_VERSION: '' })).toThrow(
      /TERMS_VERSION/,
    );
    expect(() =>
      loadEnv({ ...productionBase, PRIVACY_VERSION: undefined }),
    ).toThrow(/PRIVACY_VERSION/);
    expect(loadEnv(productionBase).TERMS_VERSION).toBe('2026-12-01');
  });

  it('rejects version names with spaces or line breaks', () => {
    expect(() => loadEnv({ ...valid, TERMS_VERSION: 'v 1' })).toThrow(
      /TERMS_VERSION/,
    );
    expect(() => loadEnv({ ...valid, PRIVACY_VERSION: 'v1\nx' })).toThrow(
      /PRIVACY_VERSION/,
    );
  });
});

describe('loadEnv require age 14', () => {
  it('asks for the age check by default and reads true or false text', () => {
    expect(loadEnv(valid).REQUIRE_AGE_14).toBe(true);
    expect(loadEnv({ ...valid, REQUIRE_AGE_14: '' }).REQUIRE_AGE_14).toBe(true);
    expect(loadEnv({ ...valid, REQUIRE_AGE_14: 'true' }).REQUIRE_AGE_14).toBe(
      true,
    );
    // 글자 'false'를 Boolean()으로 바꾸면 참이 되므로 따로 읽는다.
    expect(loadEnv({ ...valid, REQUIRE_AGE_14: 'false' }).REQUIRE_AGE_14).toBe(
      false,
    );
    expect(() => loadEnv({ ...valid, REQUIRE_AGE_14: 'maybe' })).toThrow(
      /REQUIRE_AGE_14/,
    );
  });
});

describe('loadEnv deploy environment', () => {
  it('refuses to start when NODE_ENV is production and DEPLOY_ENV is missing or odd', () => {
    for (const value of [undefined, '', 'prod', 'Staging', 'development']) {
      expect(() => loadEnv({ ...productionBase, DEPLOY_ENV: value })).toThrow(
        /DEPLOY_ENV/,
      );
    }
  });

  it.each(['staging', 'production'])(
    'accepts DEPLOY_ENV=%s in production',
    (value) => {
      expect(loadEnv({ ...productionBase, DEPLOY_ENV: value }).DEPLOY_ENV).toBe(
        value,
      );
    },
  );

  it('needs no DEPLOY_ENV in development or test, but rejects a wrong value if given', () => {
    expect(loadEnv(valid).DEPLOY_ENV).toBeUndefined();
    expect(loadEnv({ ...valid, DEPLOY_ENV: '' }).DEPLOY_ENV).toBeUndefined();
    expect(
      loadEnv({ ...valid, NODE_ENV: 'development' }).DEPLOY_ENV,
    ).toBeUndefined();
    expect(() => loadEnv({ ...valid, DEPLOY_ENV: 'qa' })).toThrow(/DEPLOY_ENV/);
  });

  it('refuses to start when DEPLOY_ENV is set but NODE_ENV is not production', () => {
    for (const nodeEnv of ['development', 'test']) {
      for (const deployEnv of ['staging', 'production']) {
        expect(() =>
          loadEnv({ ...valid, NODE_ENV: nodeEnv, DEPLOY_ENV: deployEnv }),
        ).toThrow(/NODE_ENV: DEPLOY_ENV가 있으면/);
      }
    }
    // 운영 env 파일에 .env.example의 NODE_ENV=development가 남은 경우.
    expect(() =>
      loadEnv({ ...productionBase, NODE_ENV: 'development' }),
    ).toThrow(/NODE_ENV/);
    // DEPLOY_ENV가 비어 있으면 없는 값으로 본다(개발·시험은 그대로 뜬다).
    expect(() => loadEnv({ ...valid, DEPLOY_ENV: '' })).not.toThrow();
  });

  it('refuses to start in production when ALLOW_FAKE_ADAPTERS is set', () => {
    // 쉼표·공백뿐인 값도 "값이 있는" 것이다(파싱하면 빈 목록이어도 운영에는 이 변수가 아예 없어야 한다).
    for (const value of [
      'PAYMENT_ADAPTER',
      ' , ,PAYMENT_ADAPTER',
      ' , ',
      ',',
      ' ',
    ]) {
      expect(() =>
        loadEnv({
          ...productionBase,
          DEPLOY_ENV: 'production',
          ALLOW_FAKE_ADAPTERS: value,
        }),
      ).toThrow(/ALLOW_FAKE_ADAPTERS/);
    }
  });

  it('accepts ALLOW_FAKE_ADAPTERS only on staging and parses the list', () => {
    const staging = { ...productionBase, DEPLOY_ENV: 'staging' };
    expect(loadEnv(staging).ALLOW_FAKE_ADAPTERS).toEqual([]);
    expect(
      loadEnv({ ...staging, ALLOW_FAKE_ADAPTERS: '' }).ALLOW_FAKE_ADAPTERS,
    ).toEqual([]);
    expect(
      loadEnv({
        ...staging,
        ALLOW_FAKE_ADAPTERS: 'PAYMENT_ADAPTER, PAYOUT_ADAPTER,,PAYMENT_ADAPTER',
      }).ALLOW_FAKE_ADAPTERS,
    ).toEqual(['PAYMENT_ADAPTER', 'PAYOUT_ADAPTER']);
  });

  it('rejects ALLOW_FAKE_ADAPTERS when DEPLOY_ENV is not staging, even in development', () => {
    expect(() =>
      loadEnv({ ...valid, ALLOW_FAKE_ADAPTERS: 'PAYMENT_ADAPTER' }),
    ).toThrow(/ALLOW_FAKE_ADAPTERS/);
  });
});

describe('loadEnv error tracking settings', () => {
  it('refuses to start in production without SENTRY_DSN, but only on DEPLOY_ENV=production', () => {
    for (const value of [undefined, '']) {
      expect(() =>
        loadEnv({
          ...productionBase,
          DEPLOY_ENV: 'production',
          SENTRY_DSN: value,
        }),
      ).toThrow(/SENTRY_DSN/);
    }
    // 스테이징은 DSN 전에도 떠야 한다(시작 때 경고만 남는다).
    for (const value of [undefined, '']) {
      expect(
        loadEnv({
          ...productionBase,
          DEPLOY_ENV: 'staging',
          SENTRY_DSN: value,
        }).SENTRY_DSN,
      ).toBeUndefined();
    }
    expect(loadEnv(valid).SENTRY_DSN).toBeUndefined();
    expect(loadEnv({ ...valid, SENTRY_DSN: '' }).SENTRY_DSN).toBeUndefined();
  });

  it('refuses a malformed DSN on production even though staging warns about a missing one', () => {
    expect(() =>
      loadEnv({ ...productionBase, SENTRY_DSN: 'not a dsn' }),
    ).toThrow(/SENTRY_DSN/);
    expect(() =>
      loadEnv({
        ...productionBase,
        DEPLOY_ENV: 'staging',
        SENTRY_DSN: 'not a dsn',
      }),
    ).toThrow(/SENTRY_DSN/);
  });

  it('accepts a DSN shaped like https://key@host/123', () => {
    const dsn = 'https://publickey@o1.ingest.sentry.io/4500';
    expect(loadEnv({ ...valid, SENTRY_DSN: dsn }).SENTRY_DSN).toBe(dsn);
  });

  it.each([
    'http://key@host/1',
    'https://host/1',
    'not a dsn',
    'https://k@h/x',
  ])('rejects a malformed DSN without echoing it (%s)', (bad) => {
    let message = '';
    try {
      loadEnv({ ...valid, SENTRY_DSN: bad });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/SENTRY_DSN/);
    expect(message).not.toContain(bad);
  });

  it('has no separate SENTRY_ENVIRONMENT key: DEPLOY_ENV is the only environment name', () => {
    expect(
      loadEnv({ ...valid, SENTRY_ENVIRONMENT: 'staging' }),
    ).not.toHaveProperty('SENTRY_ENVIRONMENT');
  });
});

describe('loadEnv minimum app version and store urls', () => {
  it('treats them as optional, in production too', () => {
    const env = loadEnv(valid);
    expect(env.MIN_APP_VERSION).toBeUndefined();
    expect(env.APP_STORE_URL).toBeUndefined();
    const prod = loadEnv({
      ...productionBase,
      MIN_APP_VERSION: '',
      APP_STORE_URL: '',
      PLAY_STORE_URL: '',
    });
    expect(prod.MIN_APP_VERSION).toBe('');
  });

  it('accepts a three-part numeric version', () => {
    expect(
      loadEnv({ ...valid, MIN_APP_VERSION: '1.0.0' }).MIN_APP_VERSION,
    ).toBe('1.0.0');
    expect(
      loadEnv({ ...valid, MIN_APP_VERSION: '12.340.5' }).MIN_APP_VERSION,
    ).toBe('12.340.5');
  });

  it.each([
    '1.0',
    '1',
    'v1.0.0',
    '1.0.0+1',
    '1.0.0-beta',
    ' 1.0.0',
    '1.0.x',
    '1.0.0.0',
    '9999999.0.0',
  ])('rejects the malformed version %j', (value) => {
    expect(() => loadEnv({ ...valid, MIN_APP_VERSION: value })).toThrow(
      /MIN_APP_VERSION/,
    );
  });

  it('accepts https store urls and rejects other schemes and spaces', () => {
    const env = loadEnv({
      ...valid,
      APP_STORE_URL: 'https://apps.apple.com/kr/app/cora/id0000000000',
      PLAY_STORE_URL: 'https://play.google.com/store/apps/details?id=kr.cora',
    });
    expect(env.APP_STORE_URL).toBe(
      'https://apps.apple.com/kr/app/cora/id0000000000',
    );
    expect(() =>
      loadEnv({ ...valid, APP_STORE_URL: 'http://apps.apple.com/x' }),
    ).toThrow(/APP_STORE_URL/);
    expect(() =>
      loadEnv({ ...valid, PLAY_STORE_URL: 'itms-apps://apps.apple.com/x' }),
    ).toThrow(/PLAY_STORE_URL/);
    expect(() =>
      loadEnv({ ...valid, PLAY_STORE_URL: 'https://play.google.com/a b' }),
    ).toThrow(/PLAY_STORE_URL/);
  });
});

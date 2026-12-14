import { Env, loadEnv } from '../config/env';
import { assertNoFakesInProduction } from './assert-no-fakes';

const env: Env = {
  NODE_ENV: 'test',
  PORT: 3000,
  DATABASE_URL: 'postgresql://x',
  DIRECT_URL: 'postgresql://x',
  SUPABASE_URL: 'https://x.supabase.co',
  PUSH_ADAPTER: 'real',
  FCM_SERVICE_ACCOUNT_JSON: '{}',
  STORE_LINK_ADAPTER: 'real',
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
  POST_PLACE_REF_ADAPTER: 'real',
  SMS_ADAPTER: 'real',
  AUTH_ADMIN_ADAPTER: 'real',
  SNS_PLATFORMS_ENABLED: [],
  ALLOW_FAKE_ADAPTERS: [],
  DEPLOY_ENV: 'production',
  NAVER_SEARCH_API: 'openapi',
  REDIS_URL: 'redis://redis.internal:6379',
  FEE_RATE_STORE_OFFER: 10,
  FEE_RATE_BID: 10,
  FAKE_CLOCK_OFFSET_DAYS: 0,
  TRUST_PROXY_HOPS: 0,
  RATE_LIMIT_IP_PER_MIN: 600,
  RATE_LIMIT_USER_PER_MIN: 120,
  DELIVERY_CONFIRMATION_ENABLED: true,
  COLLAB_DISCLAIMER_TEXT: '면책 문구',
  ADMIN_WEB_ENABLED: 'off',
  TERMS_VERSION: 'v1',
  PRIVACY_VERSION: 'v1',
  REQUIRE_AGE_14: true,
};

describe('assertNoFakesInProduction', () => {
  it('throws in production when any adapter is fake', () => {
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'production',
        PUSH_ADAPTER: 'fake',
      }),
    ).toThrow(/PUSH_ADAPTER/);
  });

  it('allows fake adapters in development and test', () => {
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'development',
        DEPLOY_ENV: undefined,
        PUSH_ADAPTER: 'fake',
      }),
    ).not.toThrow();
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'test',
        DEPLOY_ENV: undefined,
        PUSH_ADAPTER: 'fake',
      }),
    ).not.toThrow();
  });

  it('allows production when every adapter is real', () => {
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'production',
        PUSH_ADAPTER: 'real',
        FCM_SERVICE_ACCOUNT_JSON: '{}',
      }),
    ).not.toThrow();
  });

  it('throws in production when STORE_LINK_ADAPTER is fake', () => {
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'production',
        STORE_LINK_ADAPTER: 'fake',
      }),
    ).toThrow(/STORE_LINK_ADAPTER/);
  });

  it.each([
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
  ])('throws in production when %s is fake', (key) => {
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'production',
        [key]: 'fake',
      }),
    ).toThrow(new RegExp(key));
  });

  it('throws in production when SMS_ADAPTER is fake', () => {
    // 가짜 문자 어댑터는 인증번호를 보내지 않아 운영에서 아무도 로그인하지 못한다. 조용히 뜨지 않고 시작을 거부한다.
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'production',
        SMS_ADAPTER: 'fake',
      }),
    ).toThrow(/SMS_ADAPTER/);
  });

  it('scans any key ending in _ADAPTER so future adapters are covered', () => {
    const withExtra = {
      ...env,
      NODE_ENV: 'production',
      FOO_ADAPTER: 'fake',
    } as unknown as Env;
    expect(() => assertNoFakesInProduction(withExtra)).toThrow(/FOO_ADAPTER/);
  });

  it('rejects fake place search in production', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DEPLOY_ENV: 'staging',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'real',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'fake',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'real',
      YOUTUBE_STATS_ADAPTER: 'real',
      YOUTUBE_API_KEY: 'yt-api-key',
      POST_PLACE_REF_ADAPTER: 'real',
      SMS_ADAPTER: 'real',
      AUTH_ADMIN_ADAPTER: 'real',
      SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
      REDIS_URL: 'redis://redis.internal:6379',
      OPERATOR_EMAIL: 'ops@example.com',
      RESEND_API_KEY: 're_test_key_0000',
      OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
      TERMS_VERSION: 'v1',
      PRIVACY_VERSION: 'v1',
      PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
      PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
      TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
      API_PUBLIC_BASE_URL: 'https://api.example.com',
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(
      /PLACE_SEARCH_ADAPTER/,
    );
  });

  it('refuses a production environment that explicitly picks a fake payment adapter', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DEPLOY_ENV: 'staging',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'fake',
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
      SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
      NAVER_SEARCH_CLIENT_ID: 'id',
      NAVER_SEARCH_CLIENT_SECRET: 'secret',
      REDIS_URL: 'redis://redis.internal:6379',
      OPERATOR_EMAIL: 'ops@example.com',
      RESEND_API_KEY: 're_test_key_0000',
      OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
      TERMS_VERSION: 'v1',
      PRIVACY_VERSION: 'v1',
      PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
      PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
      TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
      API_PUBLIC_BASE_URL: 'https://api.example.com',
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(/PAYMENT_ADAPTER/);
  });

  it('keeps the defaulted dev adapters on the Env object so they stay checked', () => {
    const loaded = loadEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      PUSH_ADAPTER: 'fake',
      STORE_LINK_ADAPTER: 'fake',
    });
    expect(loaded.PAYMENT_ADAPTER).toBe('fake');
    expect(() =>
      assertNoFakesInProduction({
        ...loaded,
        NODE_ENV: 'production',
        DEPLOY_ENV: 'staging',
      }),
    ).toThrow(/PAYOUT_ADAPTER/);
  });

  it.each(['PLATFORM_METRICS_ADAPTER', 'SNS_CONNECT_ADAPTER'])(
    'rejects a production environment that explicitly picks a fake %s',
    (key) => {
      const loaded = loadEnv({
        NODE_ENV: 'production',
        DEPLOY_ENV: 'staging',
        DATABASE_URL: 'postgresql://x',
        DIRECT_URL: 'postgresql://x',
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'k',
        PUSH_ADAPTER: 'real',
        FCM_SERVICE_ACCOUNT_JSON: '{}',
        STORE_LINK_ADAPTER: 'real',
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
        SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
        [key]: 'fake',
        NAVER_SEARCH_CLIENT_ID: 'id',
        NAVER_SEARCH_CLIENT_SECRET: 'secret',
        REDIS_URL: 'redis://redis.internal:6379',
        OPERATOR_EMAIL: 'ops@example.com',
        RESEND_API_KEY: 're_test_key_0000',
        OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
        TERMS_VERSION: 'v1',
        PRIVACY_VERSION: 'v1',
        PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
        PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
        TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
        API_PUBLIC_BASE_URL: 'https://api.example.com',
      });
      expect(() => assertNoFakesInProduction(loaded)).toThrow(new RegExp(key));
    },
  );

  it('keeps the SNS adapters defaulted to fake on the Env object outside production', () => {
    const loaded = loadEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      PUSH_ADAPTER: 'fake',
      STORE_LINK_ADAPTER: 'fake',
    });
    expect(loaded.PLATFORM_METRICS_ADAPTER).toBe('fake');
    expect(loaded.SNS_CONNECT_ADAPTER).toBe('fake');
  });

  it('refuses to start in production when BLOG_FEED_ADAPTER is fake', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DEPLOY_ENV: 'staging',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'real',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'real',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'fake',
      YOUTUBE_STATS_ADAPTER: 'real',
      YOUTUBE_API_KEY: 'yt-api-key',
      POST_PLACE_REF_ADAPTER: 'real',
      SMS_ADAPTER: 'real',
      AUTH_ADMIN_ADAPTER: 'real',
      SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
      NAVER_SEARCH_CLIENT_ID: 'id',
      NAVER_SEARCH_CLIENT_SECRET: 'secret',
      REDIS_URL: 'redis://redis.internal:6379',
      OPERATOR_EMAIL: 'ops@example.com',
      RESEND_API_KEY: 're_test_key_0000',
      OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
      TERMS_VERSION: 'v1',
      PRIVACY_VERSION: 'v1',
      PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
      PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
      TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
      API_PUBLIC_BASE_URL: 'https://api.example.com',
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(
      /BLOG_FEED_ADAPTER/,
    );
    // 개발 기본값(fake)도 Env에 남아 운영으로 옮겨지면 잡힌다.
    const dev = loadEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
    });
    expect(dev.BLOG_FEED_ADAPTER).toBe('fake');
  });

  it('refuses to start in production when YOUTUBE_STATS_ADAPTER is fake', () => {
    // 가짜 유튜브 통계는 지어낸 조회수를 정산에 쓰게 되므로 운영에서는 시작을 거부한다.
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DEPLOY_ENV: 'staging',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'real',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'real',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'real',
      YOUTUBE_STATS_ADAPTER: 'fake',
      POST_PLACE_REF_ADAPTER: 'real',
      SMS_ADAPTER: 'real',
      AUTH_ADMIN_ADAPTER: 'real',
      SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
      NAVER_SEARCH_CLIENT_ID: 'id',
      NAVER_SEARCH_CLIENT_SECRET: 'secret',
      REDIS_URL: 'redis://redis.internal:6379',
      OPERATOR_EMAIL: 'ops@example.com',
      RESEND_API_KEY: 're_test_key_0000',
      OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
      TERMS_VERSION: 'v1',
      PRIVACY_VERSION: 'v1',
      PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
      PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
      TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
      API_PUBLIC_BASE_URL: 'https://api.example.com',
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(
      /YOUTUBE_STATS_ADAPTER/,
    );
  });

  it('rejects startup in production when POST_PLACE_REF_ADAPTER is fake', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DEPLOY_ENV: 'staging',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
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
      POST_PLACE_REF_ADAPTER: 'fake',
      SMS_ADAPTER: 'real',
      AUTH_ADMIN_ADAPTER: 'real',
      SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
      NAVER_SEARCH_CLIENT_ID: 'id',
      NAVER_SEARCH_CLIENT_SECRET: 'secret',
      REDIS_URL: 'redis://redis.internal:6379',
      OPERATOR_EMAIL: 'ops@example.com',
      RESEND_API_KEY: 're_test_key_0000',
      OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
      TERMS_VERSION: 'v1',
      PRIVACY_VERSION: 'v1',
      PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
      PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
      TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
      API_PUBLIC_BASE_URL: 'https://api.example.com',
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(
      /POST_PLACE_REF_ADAPTER/,
    );
  });
});

// 스테이징과 운영은 둘 다 NODE_ENV=production이고 DEPLOY_ENV로 갈린다(소유자 결정 2026-12-06).
describe('assertNoFakesInProduction deploy environments', () => {
  const production = { ...env, NODE_ENV: 'production' as const };
  const staging = { ...production, DEPLOY_ENV: 'staging' as const };

  // 손으로 쓴 운영 환경 변수 묶음(모두 real). 시험 진입점과 같은 loadEnv를 거친다.
  const productionRaw = {
    NODE_ENV: 'production',
    DEPLOY_ENV: 'production',
    SENTRY_DSN: 'https://publickey@o1.ingest.sentry.io/123',
    DATABASE_URL: 'postgresql://x',
    DIRECT_URL: 'postgresql://x',
    SUPABASE_URL: 'https://x.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'k',
    PUSH_ADAPTER: 'real',
    FCM_SERVICE_ACCOUNT_JSON: '{}',
    STORE_LINK_ADAPTER: 'real',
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
    SEND_SMS_HOOK_SECRET: 'v1,whsec_AAAA',
    NAVER_SEARCH_CLIENT_ID: 'id',
    NAVER_SEARCH_CLIENT_SECRET: 'secret',
    REDIS_URL: 'redis://redis.internal:6379',
    OPERATOR_EMAIL: 'ops@example.com',
    RESEND_API_KEY: 're_test_key_0000',
    OPERATOR_ALERT_FROM: 'Cora <alerts@example.com>',
    TERMS_VERSION: 'v1',
    PRIVACY_VERSION: 'v1',
    PAYOUT_ACCOUNT_KEY: Buffer.alloc(32, 9).toString('base64'),
    PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
    TRACKING_FINGERPRINT_KEY: 't'.repeat(32),
    API_PUBLIC_BASE_URL: 'https://api.example.com',
  };

  it('checks fakes whenever DEPLOY_ENV is set', () => {
    // NODE_ENV가 production이 아니어도 DEPLOY_ENV가 있으면 검사를 건너뛰지 않는다(운영 안전장치가 통째로 꺼지는 길).
    for (const nodeEnv of ['development', 'test'] as const) {
      expect(() =>
        assertNoFakesInProduction({
          ...env,
          NODE_ENV: nodeEnv,
          DEPLOY_ENV: 'production',
          PAYMENT_ADAPTER: 'fake',
        }),
      ).toThrow(/PAYMENT_ADAPTER/);
    }
    // 스테이징의 ALLOW_FAKE_ADAPTERS 허용 동작은 그대로다.
    expect(
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'development',
        DEPLOY_ENV: 'staging',
        PAYMENT_ADAPTER: 'fake',
        ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER'],
      }),
    ).toEqual(['PAYMENT_ADAPTER']);
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'development',
        DEPLOY_ENV: 'staging',
        PAYOUT_ADAPTER: 'fake',
        ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER'],
      }),
    ).toThrow(/PAYOUT_ADAPTER/);
  });

  it('keeps allowing a listed fake on staging when NODE_ENV is production', () => {
    expect(
      assertNoFakesInProduction({
        ...staging,
        PAYMENT_ADAPTER: 'fake',
        ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER'],
      }),
    ).toEqual(['PAYMENT_ADAPTER']);
  });

  it('refuses to start in production when ALLOW_FAKE_ADAPTERS is set', () => {
    // 가짜가 하나도 없어도, 목록이 있는 것만으로 거부한다(운영 설정에 허용이 남지 않게).
    expect(() =>
      assertNoFakesInProduction({
        ...production,
        DEPLOY_ENV: 'production',
        ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER'],
      }),
    ).toThrow(/ALLOW_FAKE_ADAPTERS/);
    expect(() =>
      assertNoFakesInProduction({
        ...production,
        DEPLOY_ENV: 'production',
        PAYMENT_ADAPTER: 'fake',
        ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER'],
      }),
    ).toThrow(/ALLOW_FAKE_ADAPTERS/);
  });

  it('allows only the listed fake adapters on staging', () => {
    const used = assertNoFakesInProduction({
      ...staging,
      PAYMENT_ADAPTER: 'fake',
      PAYOUT_ADAPTER: 'fake',
      ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER', 'PAYOUT_ADAPTER'],
    });
    // 시작 때 한 줄 경고에 쓸 키 이름만 돌려준다.
    expect(used).toEqual(['PAYMENT_ADAPTER', 'PAYOUT_ADAPTER']);
  });

  it('still refuses unlisted fake adapters on staging', () => {
    let message = '';
    try {
      assertNoFakesInProduction({
        ...staging,
        PAYMENT_ADAPTER: 'fake',
        PAYOUT_ADAPTER: 'fake',
        ALLOW_FAKE_ADAPTERS: ['PAYMENT_ADAPTER'],
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/PAYOUT_ADAPTER/);
    expect(message).not.toMatch(/PAYMENT_ADAPTER/);
  });

  it('refuses an unknown adapter name in ALLOW_FAKE_ADAPTERS', () => {
    expect(() =>
      assertNoFakesInProduction({
        ...staging,
        ALLOW_FAKE_ADAPTERS: ['PAYMNET_ADAPTER'],
      }),
    ).toThrow(/PAYMNET_ADAPTER/);
    // 어댑터 키가 아닌 이름도 거부한다.
    expect(() =>
      assertNoFakesInProduction({
        ...staging,
        ALLOW_FAKE_ADAPTERS: ['DATABASE_URL'],
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('refuses to start when NODE_ENV is production and DEPLOY_ENV is missing', () => {
    expect(() =>
      assertNoFakesInProduction({ ...production, DEPLOY_ENV: undefined }),
    ).toThrow(/DEPLOY_ENV/);
    expect(() =>
      assertNoFakesInProduction({
        ...production,
        DEPLOY_ENV: 'prod' as unknown as 'production',
      }),
    ).toThrow(/DEPLOY_ENV/);
  });

  it('does not need DEPLOY_ENV outside production', () => {
    expect(
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'development',
        DEPLOY_ENV: undefined,
        PAYMENT_ADAPTER: 'fake',
      }),
    ).toEqual([]);
  });

  it('does not treat the disabled content draft adapter as a fake in production', () => {
    // AI 초안은 어댑터 키가 없다. 옛 배포 설정에 CONTENT_DRAFT_ADAPTER=fake가 남아 있어도 읽지 않아 운영이 막히지 않는다.
    const loaded = loadEnv({ ...productionRaw, CONTENT_DRAFT_ADAPTER: 'fake' });
    expect(loaded).not.toHaveProperty('CONTENT_DRAFT_ADAPTER');
    expect(assertNoFakesInProduction(loaded)).toEqual([]);
  });

  it('keeps a loaded production environment startable with every real adapter', () => {
    expect(assertNoFakesInProduction(loadEnv(productionRaw))).toEqual([]);
  });

  it('lets a loaded staging environment start with a listed fake only', () => {
    const raw = {
      ...productionRaw,
      DEPLOY_ENV: 'staging',
      SENTRY_DSN: undefined,
      PAYMENT_ADAPTER: 'fake',
      ALLOW_FAKE_ADAPTERS: ' PAYMENT_ADAPTER , ,PAYMENT_ADAPTER',
    };
    expect(assertNoFakesInProduction(loadEnv(raw))).toEqual([
      'PAYMENT_ADAPTER',
    ]);
    expect(() =>
      assertNoFakesInProduction(loadEnv({ ...raw, PAYOUT_ADAPTER: 'fake' })),
    ).toThrow(/PAYOUT_ADAPTER/);
  });
});

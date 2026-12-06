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
  CONTENT_DRAFT_ADAPTER: 'real',
  PAYMENT_ADAPTER: 'real',
  PAYOUT_ADAPTER: 'real',
  VIEW_COUNT_ADAPTER: 'real',
  INSTAGRAM_ADAPTER: 'real',
  OPERATOR_ALERT_ADAPTER: 'real',
  PLACE_SEARCH_ADAPTER: 'real',
  PLATFORM_METRICS_ADAPTER: 'real',
  SNS_CONNECT_ADAPTER: 'real',
  BLOG_FEED_ADAPTER: 'real',
  POST_PLACE_REF_ADAPTER: 'real',
  SMS_ADAPTER: 'real',
  AUTH_ADMIN_ADAPTER: 'real',
  SNS_PLATFORMS_ENABLED: [],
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
        PUSH_ADAPTER: 'fake',
      }),
    ).not.toThrow();
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'test',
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

  it('throws in production when CONTENT_DRAFT_ADAPTER is fake', () => {
    expect(() =>
      assertNoFakesInProduction({
        ...env,
        NODE_ENV: 'production',
        CONTENT_DRAFT_ADAPTER: 'fake',
      }),
    ).toThrow(/CONTENT_DRAFT_ADAPTER/);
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
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      CONTENT_DRAFT_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'real',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'fake',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'real',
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
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(
      /PLACE_SEARCH_ADAPTER/,
    );
  });

  it('refuses a production environment that explicitly picks a fake payment adapter', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      CONTENT_DRAFT_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'fake',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'real',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'real',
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
      CONTENT_DRAFT_ADAPTER: 'fake',
    });
    expect(loaded.PAYMENT_ADAPTER).toBe('fake');
    expect(() =>
      assertNoFakesInProduction({ ...loaded, NODE_ENV: 'production' }),
    ).toThrow(/PAYOUT_ADAPTER/);
  });

  it.each(['PLATFORM_METRICS_ADAPTER', 'SNS_CONNECT_ADAPTER'])(
    'rejects a production environment that explicitly picks a fake %s',
    (key) => {
      const loaded = loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://x',
        DIRECT_URL: 'postgresql://x',
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'k',
        PUSH_ADAPTER: 'real',
        FCM_SERVICE_ACCOUNT_JSON: '{}',
        STORE_LINK_ADAPTER: 'real',
        CONTENT_DRAFT_ADAPTER: 'real',
        PAYMENT_ADAPTER: 'real',
        PAYOUT_ADAPTER: 'real',
        VIEW_COUNT_ADAPTER: 'real',
        INSTAGRAM_ADAPTER: 'real',
        OPERATOR_ALERT_ADAPTER: 'real',
        PLACE_SEARCH_ADAPTER: 'real',
        PLATFORM_METRICS_ADAPTER: 'real',
        SNS_CONNECT_ADAPTER: 'real',
        BLOG_FEED_ADAPTER: 'real',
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
      CONTENT_DRAFT_ADAPTER: 'fake',
    });
    expect(loaded.PLATFORM_METRICS_ADAPTER).toBe('fake');
    expect(loaded.SNS_CONNECT_ADAPTER).toBe('fake');
  });

  it('refuses to start in production when BLOG_FEED_ADAPTER is fake', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      CONTENT_DRAFT_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'real',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'real',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'fake',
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
      CONTENT_DRAFT_ADAPTER: 'real',
    });
    expect(dev.BLOG_FEED_ADAPTER).toBe('fake');
  });

  it('rejects startup in production when POST_PLACE_REF_ADAPTER is fake', () => {
    const loaded = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://x',
      DIRECT_URL: 'postgresql://x',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: '{}',
      STORE_LINK_ADAPTER: 'real',
      CONTENT_DRAFT_ADAPTER: 'real',
      PAYMENT_ADAPTER: 'real',
      PAYOUT_ADAPTER: 'real',
      VIEW_COUNT_ADAPTER: 'real',
      INSTAGRAM_ADAPTER: 'real',
      OPERATOR_ALERT_ADAPTER: 'real',
      PLACE_SEARCH_ADAPTER: 'real',
      PLATFORM_METRICS_ADAPTER: 'real',
      SNS_CONNECT_ADAPTER: 'real',
      BLOG_FEED_ADAPTER: 'real',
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
    });
    expect(() => assertNoFakesInProduction(loaded)).toThrow(
      /POST_PLACE_REF_ADAPTER/,
    );
  });
});

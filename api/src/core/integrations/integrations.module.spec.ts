import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AppError } from '../common/errors/app-error';
import { CommonModule } from '../common/common.module';
import { Global, Module } from '@nestjs/common';
import { FakePushDeviceStore } from '../../../test/support/fake-push-device-store';
import { PushDeviceStore } from './push/push-device-store';
import { throwawayServiceAccount } from '../../../test/support/fcm-service-account';
import { FcmPushAdapter } from './push/fcm-push.adapter';
import { IntegrationsModule } from './integrations.module';
import { FakePushAdapter } from './push/fake-push.adapter';
import { PushPort } from './push/push.port';
import { FakePaymentAdapter } from './payment/fake-payment.adapter';
import { PaymentPort } from './payment/payment.port';
import { FakePayoutAdapter } from './payout/fake-payout.adapter';
import { PayoutPort } from './payout/payout.port';
import { FakeViewCountAdapter } from './view-count/fake-view-count.adapter';
import { ViewCountPort } from './view-count/view-count.port';
import { FakeInstagramAdapter } from './instagram/fake-instagram.adapter';
import { InstagramPort } from './instagram/instagram.port';
import { InstagramPortfolioAdapter } from './instagram-login';
import { FakeOperatorAlertAdapter } from './operator-alert/fake-operator-alert.adapter';
import { OperatorAlertPort } from './operator-alert/operator-alert.port';
import { OPERATOR_ALERT_SENDER } from './operator-alert/operator-alert-sender';
import { EmailOperatorAlertAdapter } from './operator-alert/email-operator-alert.adapter';
import { QueuedOperatorAlert } from './operator-alert/queued-operator-alert';
import { FakeSmsAdapter } from './sms/fake-sms.adapter';
import { AuthAdminPort } from './auth-admin/auth-admin.port';
import { FakeAuthAdminAdapter } from './auth-admin/fake-auth-admin.adapter';
import { SupabaseAuthAdminAdapter } from './auth-admin/supabase-auth-admin.adapter';
import { SmsPort } from './sms/sms.port';
import { FakeStoreLinkAdapter } from './store-link/fake-store-link.adapter';
import { LinkPreviewStoreLinkAdapter } from './store-link/link-preview-store-link.adapter';
import { StoreLinkPort } from './store-link/store-link.port';
import { FakePlaceSearchAdapter } from './place-search/fake-place-search.adapter';
import { NaverPlaceSearchAdapter } from './place-search/naver-place-search.adapter';
import { PlaceSearchPort } from './place-search/place-search.port';
import { FakePlatformMetricsAdapter } from './platform-metrics/fake-platform-metrics.adapter';
import { FakeSnsConnectAdapter } from './platform-metrics/fake-sns-connect.adapter';
import { PlatformMetricsPort } from './platform-metrics/platform-metrics.port';
import { FakeSnsCallbackAdapter } from './platform-metrics/fake-sns-callback.adapter';
import {
  RoutingPlatformMetricsAdapter,
  RoutingSnsCallbackAdapter,
  RoutingSnsConnectAdapter,
} from './platform-metrics/routing-adapters';
import { LegacyViewCountAdapter } from './view-count/legacy-view-count.adapter';
import { SnsCallbackPort } from './platform-metrics/sns-callback.port';
import { SnsConnectPort } from './platform-metrics/sns-connect.port';
import { BlogFeedPort } from './blog-feed/blog-feed.port';
import {
  FakeYoutubeStatsAdapter,
  RealYoutubeStatsAdapter,
  YoutubeStatsPort,
} from './youtube';
import { FakeBlogFeedAdapter } from './blog-feed/fake-blog-feed.adapter';
import { NaverBlogRssAdapter } from './blog-feed/naver-blog-rss.adapter';
import { FakePostPlaceRefAdapter } from './post-place-ref/fake-post-place-ref.adapter';
import { PostPlaceRefPort } from './post-place-ref/post-place-ref.port';
import { defaultHttpFetch, HTTP_FETCH } from './http/http-fetch';

// 실제 기기 저장소(DevicesModule)는 DB가 필요해서, 이 시험은 메모리 저장소를 같은 포트로 낸다.
@Global()
@Module({
  providers: [{ provide: PushDeviceStore, useClass: FakePushDeviceStore }],
  exports: [PushDeviceStore],
})
class FakeDevicesModule {}

async function build(overrides: Record<string, string> = {}) {
  return Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [
          () => ({
            PUSH_ADAPTER: 'fake',
            STORE_LINK_ADAPTER: 'fake',
            PAYMENT_ADAPTER: 'fake',
            PAYOUT_ADAPTER: 'fake',
            VIEW_COUNT_ADAPTER: 'fake',
            INSTAGRAM_ADAPTER: 'fake',
            OPERATOR_ALERT_ADAPTER: 'fake',
            PLACE_SEARCH_ADAPTER: 'fake',
            PLATFORM_METRICS_ADAPTER: 'fake',
            SNS_CONNECT_ADAPTER: 'fake',
            BLOG_FEED_ADAPTER: 'fake',
            YOUTUBE_STATS_ADAPTER: 'fake',
            POST_PLACE_REF_ADAPTER: 'fake',
            SMS_ADAPTER: 'fake',
            AUTH_ADMIN_ADAPTER: 'fake',
            PAYMENT_WEBHOOK_SECRET: 'test-secret',
            ...overrides,
          }),
        ],
      }),
      CommonModule,
      FakeDevicesModule,
      IntegrationsModule,
    ],
  }).compile();
}

describe('IntegrationsModule', () => {
  it('provides the default HttpFetch under HTTP_FETCH for real adapters to inject', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(HTTP_FETCH)).toBe(defaultHttpFetch);
  });

  it('provides FakePushAdapter when PUSH_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(PushPort)).toBeInstanceOf(FakePushAdapter);
  });

  it('provides the fake link analysis adapter when it is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(StoreLinkPort)).toBeInstanceOf(FakeStoreLinkAdapter);
  });

  it('provides FcmPushAdapter when PUSH_ADAPTER is real and the service account is valid', async () => {
    const moduleRef = await build({
      PUSH_ADAPTER: 'real',
      FCM_SERVICE_ACCOUNT_JSON: throwawayServiceAccount().json,
    });
    expect(moduleRef.get(PushPort)).toBeInstanceOf(FcmPushAdapter);
  });

  // 값이 비었거나 잘못됐으면 조용히 가짜로 돌지 않고 시작을 거부한다. 오류에는 값의 내용이 들어가면 안 된다.
  it.each([
    '',
    'not json',
    '{"project_id":"p"}',
    '{"private_key":"secret-pem"}',
  ])(
    'fails module compilation with INTERNAL when PUSH_ADAPTER is real and the service account is %p',
    async (json) => {
      const error = await build({
        PUSH_ADAPTER: 'real',
        FCM_SERVICE_ACCOUNT_JSON: json,
      }).catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: 'INTERNAL',
      } satisfies Partial<AppError>);
      expect((error as Error).message).not.toContain('secret-pem');
    },
  );

  it('provides the link preview adapter when STORE_LINK_ADAPTER is real', async () => {
    const moduleRef = await build({ STORE_LINK_ADAPTER: 'real' });
    expect(moduleRef.get(StoreLinkPort)).toBeInstanceOf(
      LinkPreviewStoreLinkAdapter,
    );
  });

  // 허용 호스트가 잘못되면 조용히 기본값으로 돌거나 넓어지지 않고 시작을 거부한다.
  it.each(['*.naver.com', '10.0.0.1', 'map.naver.com:8443'])(
    'fails module compilation with INTERNAL when STORE_LINK_ALLOWED_HOSTS is %p',
    async (hosts) => {
      await expect(
        build({
          STORE_LINK_ADAPTER: 'real',
          STORE_LINK_ALLOWED_HOSTS: hosts,
        }),
      ).rejects.toMatchObject({
        code: 'INTERNAL',
      } satisfies Partial<AppError>);
    },
  );

  it('fails module compilation with INTERNAL when STORE_LINK_ADAPTER is neither fake nor real', async () => {
    await expect(build({ STORE_LINK_ADAPTER: 'mock' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
  });

  it('provides the fake payment, payout, view count, instagram and alert adapters', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(PaymentPort)).toBeInstanceOf(FakePaymentAdapter);
    expect(moduleRef.get(PayoutPort)).toBeInstanceOf(FakePayoutAdapter);
    expect(moduleRef.get(ViewCountPort)).toBeInstanceOf(FakeViewCountAdapter);
    expect(moduleRef.get(InstagramPort)).toBeInstanceOf(FakeInstagramAdapter);
    expect(moduleRef.get(OperatorAlertPort)).toBeInstanceOf(
      FakeOperatorAlertAdapter,
    );
    // fake는 실패할 일이 없어 큐를 거치지 않는다: 입구와 발송 구현이 같은 객체다.
    expect(moduleRef.get(OPERATOR_ALERT_SENDER)).toBe(
      moduleRef.get(OperatorAlertPort),
    );
  });

  it('VIEW_COUNT_ADAPTER=real builds LegacyViewCountAdapter', async () => {
    const moduleRef = await build({ VIEW_COUNT_ADAPTER: 'real' });
    expect(moduleRef.get(ViewCountPort)).toBeInstanceOf(LegacyViewCountAdapter);
  });

  it.each(['PAYMENT_ADAPTER', 'PAYOUT_ADAPTER', 'OPERATOR_ALERT_ADAPTER'])(
    'fails module compilation with INTERNAL when %s is real',
    async (key) => {
      await expect(build({ [key]: 'real' })).rejects.toMatchObject({
        code: 'INTERNAL',
      } satisfies Partial<AppError>);
    },
  );

  it('sends operator alerts by mail through the job queue when OPERATOR_ALERT_ADAPTER is real and the settings are set', async () => {
    const moduleRef = await build({
      OPERATOR_ALERT_ADAPTER: 'real',
      RESEND_API_KEY: 're_test_key_0000',
      OPERATOR_ALERT_FROM: 'Cora <alerts@example.test>',
      OPERATOR_EMAIL: 'ops@example.test',
    });
    expect(moduleRef.get(OperatorAlertPort)).toBeInstanceOf(
      QueuedOperatorAlert,
    );
    expect(moduleRef.get(OPERATOR_ALERT_SENDER)).toBeInstanceOf(
      EmailOperatorAlertAdapter,
    );
  });

  it.each(['RESEND_API_KEY', 'OPERATOR_ALERT_FROM', 'OPERATOR_EMAIL'])(
    'refuses to start with a real operator alert adapter but without %s',
    async (missing) => {
      await expect(
        build({
          OPERATOR_ALERT_ADAPTER: 'real',
          RESEND_API_KEY: 're_test_key_0000',
          OPERATOR_ALERT_FROM: 'Cora <alerts@example.test>',
          OPERATOR_EMAIL: 'ops@example.test',
          [missing]: '',
        }),
      ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
    },
  );

  it('uses the fake place search adapter by default', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(PlaceSearchPort)).toBeInstanceOf(
      FakePlaceSearchAdapter,
    );
  });

  it('uses the naver adapter when PLACE_SEARCH_ADAPTER is real and the keys are set', async () => {
    const moduleRef = await build({
      PLACE_SEARCH_ADAPTER: 'real',
      NAVER_SEARCH_CLIENT_ID: 'id',
      NAVER_SEARCH_CLIENT_SECRET: 'secret',
    });
    expect(moduleRef.get(PlaceSearchPort)).toBeInstanceOf(
      NaverPlaceSearchAdapter,
    );
  });

  // 운영에서 키 없이 real이면 조용히 동작하지 않는 어댑터로 시작하지 않고 시작을 거부한다.
  it('refuses to start with real but without keys', async () => {
    // 키를 명시적으로 비운다: 키가 없는 설정은 process.env를 보므로, 개발자 PC의 환경값에 시험이 좌우되지 않게 한다.
    await expect(
      build({
        NODE_ENV: 'production',
        PLACE_SEARCH_ADAPTER: 'real',
        NAVER_SEARCH_CLIENT_ID: '',
        NAVER_SEARCH_CLIENT_SECRET: '',
      }),
    ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
    await expect(
      build({
        NODE_ENV: 'production',
        PLACE_SEARCH_ADAPTER: 'real',
        NAVER_SEARCH_CLIENT_ID: 'id',
        NAVER_SEARCH_CLIENT_SECRET: '',
      }),
    ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
  });

  // 개발에서는 키가 비어도 서버가 시작하고, 검색할 때 PlaceSearchError가 난다.
  it('starts in development with real but without keys', async () => {
    const moduleRef = await build({
      NODE_ENV: 'development',
      PLACE_SEARCH_ADAPTER: 'real',
    });
    expect(moduleRef.get(PlaceSearchPort)).toBeInstanceOf(
      NaverPlaceSearchAdapter,
    );
  });

  it('provides the fake SNS metrics and connect adapters', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(PlatformMetricsPort)).toBeInstanceOf(
      FakePlatformMetricsAdapter,
    );
    expect(moduleRef.get(SnsConnectPort)).toBeInstanceOf(FakeSnsConnectAdapter);
  });

  // 콜백 검증은 연결 어댑터와 같은 키(SNS_CONNECT_ADAPTER)로 고른다.
  it('provides the fake SNS callback adapter when SNS_CONNECT_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(SnsCallbackPort)).toBeInstanceOf(
      FakeSnsCallbackAdapter,
    );
  });

  const INSTAGRAM_KEYS = {
    INSTAGRAM_APP_ID: 'ig-app-id',
    INSTAGRAM_APP_SECRET: 'ig-app-secret',
    SNS_OAUTH_REDIRECT_BASE_URL: 'https://api.example.com',
  };

  it('PLATFORM_METRICS_ADAPTER=real builds the routing adapter', async () => {
    const moduleRef = await build({
      PLATFORM_METRICS_ADAPTER: 'real',
      ...INSTAGRAM_KEYS,
    });
    expect(moduleRef.get(PlatformMetricsPort)).toBeInstanceOf(
      RoutingPlatformMetricsAdapter,
    );
  });

  // 연결 어댑터와 콜백 검증은 같은 키(SNS_CONNECT_ADAPTER)로 함께 real이 된다.
  it('SNS_CONNECT_ADAPTER=real builds the routing connect and callback adapters', async () => {
    const moduleRef = await build({
      SNS_CONNECT_ADAPTER: 'real',
      ...INSTAGRAM_KEYS,
    });
    expect(moduleRef.get(SnsConnectPort)).toBeInstanceOf(
      RoutingSnsConnectAdapter,
    );
    expect(moduleRef.get(SnsCallbackPort)).toBeInstanceOf(
      RoutingSnsCallbackAdapter,
    );
  });

  // 키가 비면 조용히 가짜로 돌거나 호출할 때 터지지 않고 시작을 거부한다(개발에서도). 오류에는 키 이름만 있고 값은 없다.
  it('INSTAGRAM_ADAPTER=real builds the portfolio adapter with the instagram login keys', async () => {
    const moduleRef = await build({
      INSTAGRAM_ADAPTER: 'real',
      ...INSTAGRAM_KEYS,
    });
    expect(moduleRef.get(InstagramPort)).toBeInstanceOf(
      InstagramPortfolioAdapter,
    );
  });

  it('fails module compilation with INTERNAL when INSTAGRAM_ADAPTER is neither fake nor real', async () => {
    await expect(build({ INSTAGRAM_ADAPTER: 'mock' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
  });

  it.each([
    'PLATFORM_METRICS_ADAPTER',
    'SNS_CONNECT_ADAPTER',
    'INSTAGRAM_ADAPTER',
  ])(
    'fails module compilation with INTERNAL when %s is real and an instagram key is empty',
    async (key) => {
      for (const missing of Object.keys(INSTAGRAM_KEYS)) {
        const error = await build({
          [key]: 'real',
          ...INSTAGRAM_KEYS,
          [missing]: '',
        }).catch((e: unknown) => e);
        expect(error).toMatchObject({
          code: 'INTERNAL',
        } satisfies Partial<AppError>);
        expect((error as Error).message).toContain(missing);
        expect((error as Error).message).not.toContain('ig-app-secret');
      }
    },
  );

  it.each(['PLATFORM_METRICS_ADAPTER', 'SNS_CONNECT_ADAPTER'])(
    'fails module compilation with INTERNAL when %s is neither fake nor real',
    async (key) => {
      await expect(build({ [key]: 'mock' })).rejects.toMatchObject({
        code: 'INTERNAL',
      } satisfies Partial<AppError>);
    },
  );

  it('provides the fake blog feed adapter when BLOG_FEED_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(BlogFeedPort)).toBeInstanceOf(FakeBlogFeedAdapter);
  });

  // 실제 RSS는 키가 필요 없어 운영에서도 real만 적으면 시작한다.
  it('uses the naver rss adapter when BLOG_FEED_ADAPTER is real', async () => {
    const moduleRef = await build({
      NODE_ENV: 'production',
      BLOG_FEED_ADAPTER: 'real',
    });
    expect(moduleRef.get(BlogFeedPort)).toBeInstanceOf(NaverBlogRssAdapter);
  });

  it('fails module compilation with INTERNAL when BLOG_FEED_ADAPTER is neither fake nor real', async () => {
    await expect(build({ BLOG_FEED_ADAPTER: 'mock' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
    await expect(build({ BLOG_FEED_ADAPTER: '' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
  });

  it('provides the fake youtube stats adapter when YOUTUBE_STATS_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(YoutubeStatsPort)).toBeInstanceOf(
      FakeYoutubeStatsAdapter,
    );
  });

  it('uses the real youtube stats adapter when YOUTUBE_STATS_ADAPTER is real and a key is given', async () => {
    const moduleRef = await build({
      YOUTUBE_STATS_ADAPTER: 'real',
      YOUTUBE_API_KEY: 'yt-api-key',
    });
    expect(moduleRef.get(YoutubeStatsPort)).toBeInstanceOf(
      RealYoutubeStatsAdapter,
    );
  });

  it('fails module compilation with INTERNAL when the youtube adapter is real without a key or is unknown', async () => {
    await expect(
      build({ YOUTUBE_STATS_ADAPTER: 'real' }),
    ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
    await expect(
      build({ YOUTUBE_STATS_ADAPTER: 'mock' }),
    ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
  });

  it('provides the fake post place ref adapter when POST_PLACE_REF_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(PostPlaceRefPort)).toBeInstanceOf(
      FakePostPlaceRefAdapter,
    );
  });

  it('fails module compilation with INTERNAL when POST_PLACE_REF_ADAPTER is real or unknown', async () => {
    await expect(
      build({ POST_PLACE_REF_ADAPTER: 'real' }),
    ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
    await expect(
      build({ POST_PLACE_REF_ADAPTER: 'mock' }),
    ).rejects.toMatchObject({ code: 'INTERNAL' } satisfies Partial<AppError>);
  });

  it('provides the fake sms adapter when SMS_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(SmsPort)).toBeInstanceOf(FakeSmsAdapter);
  });

  it('fails module compilation with INTERNAL when SMS_ADAPTER is real or unknown', async () => {
    // 문자 업체 어댑터는 업체를 정한 뒤 만든다. 그 전에 real을 고르면 조용히 가짜로 돌지 않고 시작을 거부한다.
    await expect(build({ SMS_ADAPTER: 'real' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
    await expect(build({ SMS_ADAPTER: 'mock' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
  });

  it('provides the fake auth admin adapter when AUTH_ADMIN_ADAPTER is fake', async () => {
    const moduleRef = await build();
    expect(moduleRef.get(AuthAdminPort)).toBeInstanceOf(FakeAuthAdminAdapter);
  });

  it('provides the Supabase auth admin adapter when AUTH_ADMIN_ADAPTER is real', async () => {
    const moduleRef = await build({
      AUTH_ADMIN_ADAPTER: 'real',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    });
    expect(moduleRef.get(AuthAdminPort)).toBeInstanceOf(
      SupabaseAuthAdminAdapter,
    );
  });

  it('fails module compilation with INTERNAL when AUTH_ADMIN_ADAPTER is unknown', async () => {
    await expect(build({ AUTH_ADMIN_ADAPTER: 'mock' })).rejects.toMatchObject({
      code: 'INTERNAL',
    } satisfies Partial<AppError>);
  });
});

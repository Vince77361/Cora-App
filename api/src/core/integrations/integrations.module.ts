import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import { AuthAdminPort } from './auth-admin/auth-admin.port';
import { FakeAuthAdminAdapter } from './auth-admin/fake-auth-admin.adapter';
import { SupabaseAuthAdminAdapter } from './auth-admin/supabase-auth-admin.adapter';
import { FakeInstagramAdapter } from './instagram/fake-instagram.adapter';
import { InstagramPort } from './instagram/instagram.port';
import { FakeOperatorAlertAdapter } from './operator-alert/fake-operator-alert.adapter';
import { EmailOperatorAlertAdapter } from './operator-alert/email-operator-alert.adapter';
import { OPERATOR_ALERT_SENDER } from './operator-alert/operator-alert-sender';
import { OperatorAlertPort } from './operator-alert/operator-alert.port';
import { QueuedOperatorAlert } from './operator-alert/queued-operator-alert';
import { JobScheduler } from '../jobs/job-scheduler';
import { FakePaymentAdapter } from './payment/fake-payment.adapter';
import { PaymentPort } from './payment/payment.port';
import { FakePayoutAdapter } from './payout/fake-payout.adapter';
import { PayoutPort } from './payout/payout.port';
import { FakeViewCountAdapter } from './view-count/fake-view-count.adapter';
import { LegacyViewCountAdapter } from './view-count/legacy-view-count.adapter';
import { ViewCountPort } from './view-count/view-count.port';
import { FakePushAdapter } from './push/fake-push.adapter';
import { FcmPushAdapter } from './push/fcm-push.adapter';
import { parseFcmServiceAccount } from './push/fcm-service-account';
import { PushDeviceStore } from './push/push-device-store';
import { PushPort } from './push/push.port';
import { FakeSmsAdapter } from './sms/fake-sms.adapter';
import { SmsPort } from './sms/sms.port';
import { FakeStoreLinkAdapter } from './store-link/fake-store-link.adapter';
import { LinkPreviewStoreLinkAdapter } from './store-link/link-preview-store-link.adapter';
import { parseAllowedHosts } from './store-link/store-link-hosts';
import { StoreLinkPort } from './store-link/store-link.port';
import { FakePlaceSearchAdapter } from './place-search/fake-place-search.adapter';
import { NaverPlaceSearchAdapter } from './place-search/naver-place-search.adapter';
import { PlaceSearchPort } from './place-search/place-search.port';
import { FakePlatformMetricsAdapter } from './platform-metrics/fake-platform-metrics.adapter';
import { FakeSnsCallbackAdapter } from './platform-metrics/fake-sns-callback.adapter';
import { FakeSnsConnectAdapter } from './platform-metrics/fake-sns-connect.adapter';
import { PlatformMetricsPort } from './platform-metrics/platform-metrics.port';
import {
  RoutingPlatformMetricsAdapter,
  RoutingSnsCallbackAdapter,
  RoutingSnsConnectAdapter,
} from './platform-metrics/routing-adapters';
import {
  InstagramCallbackAdapter,
  InstagramConnectAdapter,
  InstagramLoginClient,
  InstagramMetricsAdapter,
  InstagramPortfolioAdapter,
  instagramRedirectUri,
  type InstagramLoginConfig,
} from './instagram-login';
import { SnsCallbackPort } from './platform-metrics/sns-callback.port';
import { SnsConnectPort } from './platform-metrics/sns-connect.port';
import { StoragePort } from './storage/storage.port';
import { BlogFeedPort } from './blog-feed/blog-feed.port';
import { FakeBlogFeedAdapter } from './blog-feed/fake-blog-feed.adapter';
import {
  FakeYoutubeStatsAdapter,
  RealYoutubeStatsAdapter,
  YoutubeStatsPort,
} from './youtube';
import { FakePostPlaceRefAdapter } from './post-place-ref/fake-post-place-ref.adapter';
import { PostPlaceRefPort } from './post-place-ref/post-place-ref.port';
import { NaverBlogRssAdapter } from './blog-feed/naver-blog-rss.adapter';
import { SupabaseStorageAdapter } from './storage/supabase-storage.adapter';
import {
  defaultHttpFetch,
  HTTP_FETCH,
  type HttpFetch,
} from './http/http-fetch';

// 실제 인스타그램(Instagram Login) 어댑터가 쓰는 앱 키와 돌아올 주소. 하나라도 비면 조용히 돌지 않고 시작을 거부한다.
// 개발에서도 거부한다(다른 real 어댑터와 같다). 메시지에는 키 이름만 적고 값은 싣지 않는다.
function instagramLoginConfig(config: ConfigService): InstagramLoginConfig {
  const appId = config.get<string>('INSTAGRAM_APP_ID') ?? '';
  const appSecret = config.get<string>('INSTAGRAM_APP_SECRET') ?? '';
  const redirectBase = config.get<string>('SNS_OAUTH_REDIRECT_BASE_URL') ?? '';
  if (appId === '' || appSecret === '' || redirectBase === '') {
    throw new AppError(
      'INTERNAL',
      'INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET, SNS_OAUTH_REDIRECT_BASE_URL이 필요해요.',
    );
  }
  return { appId, appSecret, redirectUri: instagramRedirectUri(redirectBase) };
}

@Module({
  providers: [
    // 실제 어댑터가 주입받는 밖으로 나가는 HTTP. 테스트는 이 토큰을 FakeHttpFetch.fetch로 바꿔 끼운다.
    { provide: HTTP_FETCH, useValue: defaultHttpFetch },
    // 푸시 알림. real은 FCM HTTP v1이다. 서비스 계정 키가 없거나 잘못되면 조용히 가짜로 돌지 않고 시작을 거부한다.
    {
      provide: PushPort,
      // 기기 목록은 PushDeviceStore 포트로 읽는다. 구현은 전역 DevicesModule이 낸다. 이 모듈을 DB 없이 올리는 시험(작업 큐 등)은
      // 저장소가 없어도 뜨도록 optional로 받고, 가짜는 기기 수 로그만 못 남기며 real은 만들 때 거부한다.
      inject: [
        ConfigService,
        { token: PushDeviceStore, optional: true },
        HTTP_FETCH,
        Clock,
      ],
      useFactory: (
        config: ConfigService,
        devices: PushDeviceStore | undefined,
        http: HttpFetch,
        clock: Clock,
      ): PushPort => {
        const adapter = config.get<string>('PUSH_ADAPTER');
        if (adapter === 'fake') return new FakePushAdapter(devices);
        if (adapter === 'real') {
          if (!devices) {
            throw new AppError(
              'INTERNAL',
              'PUSH_ADAPTER=real에는 기기 저장소(DevicesModule)가 필요해요.',
            );
          }
          try {
            return new FcmPushAdapter({
              serviceAccount: parseFcmServiceAccount(
                config.get<string>('FCM_SERVICE_ACCOUNT_JSON') ?? '',
              ),
              devices,
              http,
              clock,
            });
          } catch (error) {
            // 값의 내용은 개인 키라 오류에 싣지 않는다. 파서가 만든 메시지는 이름만 말한다.
            throw new AppError(
              'INTERNAL',
              error instanceof Error
                ? error.message
                : 'FCM_SERVICE_ACCOUNT_JSON이 올바르지 않아요.',
            );
          }
        }
        throw new AppError(
          'INTERNAL',
          'PUSH_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 가게 링크 분석. real은 허용 호스트의 공개 페이지에서 Open Graph 제목·설명만 읽는다(키 없음).
    // 허용 호스트 설정이 잘못되면 조용히 넓어지지 않고 시작을 거부한다. fake·real이 아닌 값이면 시작을 거부한다.
    {
      provide: StoreLinkPort,
      inject: [ConfigService, HTTP_FETCH],
      useFactory: (config: ConfigService, http: HttpFetch): StoreLinkPort => {
        const adapter = config.get<string>('STORE_LINK_ADAPTER');
        if (adapter === 'fake') return new FakeStoreLinkAdapter();
        if (adapter === 'real') {
          try {
            return new LinkPreviewStoreLinkAdapter({
              http,
              allowedHosts: parseAllowedHosts(
                config.get<string>('STORE_LINK_ALLOWED_HOSTS'),
              ),
            });
          } catch (error) {
            throw new AppError(
              'INTERNAL',
              error instanceof Error
                ? error.message
                : 'STORE_LINK_ALLOWED_HOSTS가 올바르지 않아요.',
            );
          }
        }
        throw new AppError(
          'INTERNAL',
          'STORE_LINK_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // real 구현은 "실제 연동 교체" 계획에서 만든다. 그 전에 real을 고르면 조용히 가짜로 돌지 않고 시작을 거부한다.
    {
      provide: PaymentPort,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PaymentPort => {
        const adapter = config.get<string>('PAYMENT_ADAPTER');
        if (adapter === 'fake') {
          return new FakePaymentAdapter(
            config.get<string>('PAYMENT_WEBHOOK_SECRET') || undefined,
          );
        }
        throw new AppError(
          'INTERNAL',
          '실제 결제 연동은 아직 구현되지 않았어요.',
        );
      },
    },
    {
      provide: PayoutPort,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PayoutPort => {
        const adapter = config.get<string>('PAYOUT_ADAPTER');
        if (adapter === 'fake') return new FakePayoutAdapter();
        throw new AppError(
          'INTERNAL',
          '실제 송금 연동은 아직 구현되지 않았어요.',
        );
      },
    },
    // real은 읽지 않는 구현이다. 인스타그램이 SNS 지표 어댑터로 가서 이 포트에 남는 쓰임(가게 평균·platform 없는 옛 협업)은
    // 합법적으로 읽을 실제 API가 없다(설계 5.5).
    {
      provide: ViewCountPort,
      inject: [ConfigService, Clock],
      useFactory: (config: ConfigService, clock: Clock): ViewCountPort => {
        const adapter = config.get<string>('VIEW_COUNT_ADAPTER');
        if (adapter === 'fake') return new FakeViewCountAdapter(clock);
        if (adapter === 'real') return new LegacyViewCountAdapter();
        throw new AppError(
          'INTERNAL',
          'VIEW_COUNT_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    {
      provide: InstagramPort,
      inject: [ConfigService, Clock, HTTP_FETCH],
      useFactory: (
        config: ConfigService,
        clock: Clock,
        http: HttpFetch,
      ): InstagramPort => {
        const adapter = config.get<string>('INSTAGRAM_ADAPTER');
        if (adapter === 'fake') return new FakeInstagramAdapter();
        // 포트폴리오·팔로워 읽기. 연결 어댑터와 같은 앱 키를 쓰고, 키가 비면 시작을 거부한다.
        if (adapter === 'real') {
          const client = new InstagramLoginClient({
            http,
            clock,
            config: instagramLoginConfig(config),
          });
          return new InstagramPortfolioAdapter({ client });
        }
        throw new AppError(
          'INTERNAL',
          'INSTAGRAM_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 운영자 알림을 실제로 내보내는 구현. fake는 제목만 로그에 남기고, real은 메일(Resend HTTP API)이다.
    // real인데 키·보내는 주소·받는 주소 중 하나라도 비면 시작을 거부한다(loadEnv도 막지만 모듈을 따로 올리는 곳에서도 조용히 돌지 않게).
    {
      provide: OPERATOR_ALERT_SENDER,
      inject: [ConfigService, HTTP_FETCH],
      useFactory: (
        config: ConfigService,
        http: HttpFetch,
      ): OperatorAlertPort => {
        const adapter = config.get<string>('OPERATOR_ALERT_ADAPTER');
        if (adapter === 'fake') return new FakeOperatorAlertAdapter();
        if (adapter === 'real') {
          const apiKey = config.get<string>('RESEND_API_KEY') ?? '';
          const from = config.get<string>('OPERATOR_ALERT_FROM') ?? '';
          const to = config.get<string>('OPERATOR_EMAIL') ?? '';
          if (apiKey === '' || from === '' || to.trim() === '') {
            throw new AppError(
              'INTERNAL',
              'RESEND_API_KEY, OPERATOR_ALERT_FROM, OPERATOR_EMAIL이 필요해요.',
            );
          }
          return new EmailOperatorAlertAdapter({ apiKey, from, to, http });
        }
        throw new AppError(
          'INTERNAL',
          'OPERATOR_ALERT_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 호출하는 쪽이 쓰는 입구. real이면 메일을 직접 보내지 않고 operator-alert 작업으로 큐에 올려 메일 서비스 장애가 호출자에게 번지지 않게 한다.
    // fake는 로그만 남기고 실패할 일이 없어 큐를 거치지 않는다(시험이 작업 목록을 어지럽히지 않는다).
    // JobScheduler는 JobsModule이 내므로(그 모듈이 이 모듈을 import한다) 처음 알릴 때 꺼낸다.
    {
      provide: OperatorAlertPort,
      inject: [ConfigService, OPERATOR_ALERT_SENDER, ModuleRef, Clock],
      useFactory: (
        config: ConfigService,
        sender: OperatorAlertPort,
        moduleRef: ModuleRef,
        clock: Clock,
      ): OperatorAlertPort =>
        config.get<string>('OPERATOR_ALERT_ADAPTER') === 'real'
          ? new QueuedOperatorAlert(
              () => moduleRef.get(JobScheduler, { strict: false }),
              clock,
            )
          : sender,
    },
    // 네이버 지역 검색. real이면 키가 있어야 한다. 운영에서 키가 비면 시작을 거부하고(loadEnv도 막는다),
    // 개발에서는 비어도 시작하되 검색할 때 오류가 난다.
    {
      provide: PlaceSearchPort,
      inject: [ConfigService, Clock],
      useFactory: (config: ConfigService, clock: Clock): PlaceSearchPort => {
        const adapter = config.get<string>('PLACE_SEARCH_ADAPTER');
        if (adapter === 'fake') return new FakePlaceSearchAdapter();
        if (adapter !== 'real') {
          throw new AppError(
            'INTERNAL',
            'PLACE_SEARCH_ADAPTER는 fake 또는 real이어야 해요.',
          );
        }
        const clientId = config.get<string>('NAVER_SEARCH_CLIENT_ID') ?? '';
        const clientSecret =
          config.get<string>('NAVER_SEARCH_CLIENT_SECRET') ?? '';
        if (
          config.get<string>('NODE_ENV') === 'production' &&
          (clientId === '' || clientSecret === '')
        ) {
          throw new AppError(
            'INTERNAL',
            '네이버 검색 키(NAVER_SEARCH_CLIENT_ID, NAVER_SEARCH_CLIENT_SECRET)가 필요해요.',
          );
        }
        return new NaverPlaceSearchAdapter({
          clientId,
          clientSecret,
          api:
            config.get<string>('NAVER_SEARCH_API') === 'apihub'
              ? 'apihub'
              : 'openapi',
          clock,
        });
      },
    },
    // SNS 지표 읽기·계정 연결·콜백 검증. real은 플랫폼별 라우터이고 실제 구현은 인스타그램뿐이다(틱톡·스레드는 시작 검사가 막는다).
    // 앱 키가 비면 조용히 가짜로 돌지 않고 시작을 거부한다. fake·real이 아닌 값이면 시작을 거부한다.
    {
      provide: PlatformMetricsPort,
      inject: [ConfigService, Clock, HTTP_FETCH],
      useFactory: (
        config: ConfigService,
        clock: Clock,
        http: HttpFetch,
      ): PlatformMetricsPort => {
        const adapter = config.get<string>('PLATFORM_METRICS_ADAPTER');
        if (adapter === 'fake') return new FakePlatformMetricsAdapter(clock);
        if (adapter === 'real') {
          const client = new InstagramLoginClient({
            http,
            clock,
            config: instagramLoginConfig(config),
          });
          return new RoutingPlatformMetricsAdapter({
            instagram: new InstagramMetricsAdapter({ client, clock }),
          });
        }
        throw new AppError(
          'INTERNAL',
          'PLATFORM_METRICS_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    {
      provide: SnsConnectPort,
      inject: [ConfigService, Clock, HTTP_FETCH],
      useFactory: (
        config: ConfigService,
        clock: Clock,
        http: HttpFetch,
      ): SnsConnectPort => {
        const adapter = config.get<string>('SNS_CONNECT_ADAPTER');
        if (adapter === 'fake') return new FakeSnsConnectAdapter(clock);
        if (adapter === 'real') {
          const client = new InstagramLoginClient({
            http,
            clock,
            config: instagramLoginConfig(config),
          });
          return new RoutingSnsConnectAdapter({
            instagram: new InstagramConnectAdapter({ client }),
          });
        }
        throw new AppError(
          'INTERNAL',
          'SNS_CONNECT_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 플랫폼의 해제·삭제 콜백 검증. 연결 어댑터와 같은 키로 고른다.
    {
      provide: SnsCallbackPort,
      inject: [ConfigService],
      useFactory: (config: ConfigService): SnsCallbackPort => {
        const adapter = config.get<string>('SNS_CONNECT_ADAPTER');
        if (adapter === 'fake') return new FakeSnsCallbackAdapter();
        if (adapter === 'real') {
          const { appSecret } = instagramLoginConfig(config);
          return new RoutingSnsCallbackAdapter({
            instagram: new InstagramCallbackAdapter({ appSecret }),
          });
        }
        throw new AppError(
          'INTERNAL',
          'SNS_CONNECT_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 네이버 블로그 RSS(대표 게시물 사진 후보). real은 키가 필요 없다. fake·real이 아닌 값이면 조용히 가짜로 돌지 않고 시작을 거부한다.
    {
      provide: BlogFeedPort,
      inject: [ConfigService, Clock],
      useFactory: (config: ConfigService, clock: Clock): BlogFeedPort => {
        const adapter = config.get<string>('BLOG_FEED_ADAPTER');
        if (adapter === 'fake') return new FakeBlogFeedAdapter(clock);
        if (adapter === 'real') return new NaverBlogRssAdapter({ clock });
        throw new AppError(
          'INTERNAL',
          'BLOG_FEED_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 유튜브 쇼츠 통계(YouTube Data API v3). real은 API 키가 필요하고, 비면 시작을 거부한다(loadEnv도 막지만 모듈을 따로 올리는 곳에서도 조용히 돌지 않게).
    {
      provide: YoutubeStatsPort,
      inject: [ConfigService, Clock, HTTP_FETCH],
      useFactory: (
        config: ConfigService,
        clock: Clock,
        http: HttpFetch,
      ): YoutubeStatsPort => {
        const adapter = config.get<string>('YOUTUBE_STATS_ADAPTER');
        if (adapter === 'fake') return new FakeYoutubeStatsAdapter(clock);
        if (adapter === 'real') {
          const apiKey = config.get<string>('YOUTUBE_API_KEY') ?? '';
          if (apiKey === '') {
            throw new AppError('INTERNAL', 'YOUTUBE_API_KEY가 필요해요.');
          }
          return new RealYoutubeStatsAdapter({ http, apiKey });
        }
        throw new AppError(
          'INTERNAL',
          'YOUTUBE_STATS_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 글에서 장소 정보를 읽는 포트(게시글-가게 맞추기). 실제 어댑터는 Task 18·21에서 만든다. fake·real이 아닌 값이면 조용히 가짜로 돌지 않고 시작을 거부한다.
    {
      provide: PostPlaceRefPort,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PostPlaceRefPort => {
        const adapter = config.get<string>('POST_PLACE_REF_ADAPTER');
        if (adapter === 'fake') return new FakePostPlaceRefAdapter();
        if (adapter === 'real') {
          throw new AppError(
            'INTERNAL',
            'POST_PLACE_REF_ADAPTER=real은 아직 없어요.',
          );
        }
        throw new AppError(
          'INTERNAL',
          'POST_PLACE_REF_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 인증번호 문자. 실제 문자 업체 어댑터는 업체를 정한 뒤 만든다(Task 11 남은 부분). fake·real이 아닌 값이면 조용히 가짜로 돌지 않고 시작을 거부한다.
    {
      provide: SmsPort,
      inject: [ConfigService],
      useFactory: (config: ConfigService): SmsPort => {
        const adapter = config.get<string>('SMS_ADAPTER');
        if (adapter === 'fake') return new FakeSmsAdapter();
        if (adapter === 'real') {
          throw new AppError(
            'INTERNAL',
            '실제 문자 발송 연동은 아직 구현되지 않았어요.',
          );
        }
        throw new AppError(
          'INTERNAL',
          'SMS_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // 인증 계정 삭제(탈퇴). real은 Supabase Auth 관리자 API를 서비스 역할 키로 부른다. 개발에서 real인데 키가 비면 시작은 하고
    // 지울 때 오류가 난다(운영에서는 키가 비면 loadEnv가 시작을 거부한다). fake·real이 아닌 값이면 시작을 거부한다.
    {
      provide: AuthAdminPort,
      inject: [ConfigService, HTTP_FETCH],
      useFactory: (config: ConfigService, http: HttpFetch): AuthAdminPort => {
        const adapter = config.get<string>('AUTH_ADMIN_ADAPTER');
        if (adapter === 'fake') return new FakeAuthAdminAdapter();
        if (adapter === 'real') {
          return new SupabaseAuthAdminAdapter({
            supabaseUrl: config.get<string>('SUPABASE_URL') ?? '',
            serviceRoleKey:
              config.get<string>('SUPABASE_SERVICE_ROLE_KEY') ?? '',
            http,
          });
        }
        throw new AppError(
          'INTERNAL',
          'AUTH_ADMIN_ADAPTER는 fake 또는 real이어야 해요.',
        );
      },
    },
    // Storage는 가짜/실제 전환 대상이 아니다. 개발에서도 원격 Supabase의 실제 Storage를 쓰고,
    // 테스트는 StoragePort를 FakeStoragePort로 override한다.
    {
      provide: StoragePort,
      inject: [ConfigService],
      useFactory: (config: ConfigService): StoragePort =>
        new SupabaseStorageAdapter(
          config.get<string>('SUPABASE_URL'),
          config.get<string>('SUPABASE_SERVICE_ROLE_KEY'),
        ),
    },
  ],
  exports: [
    HTTP_FETCH,
    PushPort,
    StoragePort,
    StoreLinkPort,
    PaymentPort,
    PayoutPort,
    ViewCountPort,
    InstagramPort,
    OperatorAlertPort,
    OPERATOR_ALERT_SENDER,
    PlaceSearchPort,
    PlatformMetricsPort,
    SnsConnectPort,
    SnsCallbackPort,
    PostPlaceRefPort,
    BlogFeedPort,
    YoutubeStatsPort,
    SmsPort,
    AuthAdminPort,
  ],
})
export class IntegrationsModule {}

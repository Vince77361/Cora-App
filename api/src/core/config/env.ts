import 'reflect-metadata';
import { RequiredWhenReal } from './required-when-real';
import { parseAllowFakeAdapters } from './allow-fake-adapters';
import {
  KNOWN_SNS_PLATFORMS,
  parseSnsPlatformsEnabled,
} from './sns-platforms-enabled';
import { plainToInstance, Expose, Transform, Type } from 'class-transformer';
import { COLLAB_DISCLAIMER_DEFAULT } from '../common/collaboration-policy';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MinLength,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';

// 운영이 아닌 곳에서는 비었거나 없으면 fake로 시작한다. 운영에서는 값을 반드시 직접 적어야 한다.
// 값을 채운 채로 Env에 넣어야 assertNoFakesInProduction이 모든 _ADAPTER 키를 계속 검사한다.
const DEV_DEFAULT_ADAPTER_KEYS = [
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
const BLANK_MEANS_DEFAULT_KEYS = [
  'JOBS_WORKER',
  'FEE_RATE_STORE_OFFER',
  'FEE_RATE_BID',
  'FAKE_CLOCK_OFFSET_DAYS',
  'TRUST_PROXY_HOPS',
  'RATE_LIMIT_IP_PER_MIN',
  'RATE_LIMIT_USER_PER_MIN',
  'NAVER_SEARCH_API',
  'DELIVERY_CONFIRMATION_ENABLED',
  'COLLAB_DISCLAIMER_TEXT',
  'ADMIN_WEB_ENABLED',
  'STORE_LINK_ALLOWED_HOSTS',
  'SENTRY_DSN',
  'DEPLOY_ENV',
  'ALLOW_FAKE_ADAPTERS',
] as const;
const DEV_DEFAULT_REDIS_URL = 'redis://127.0.0.1:6379';
// 개발·시험에서 버전 이름을 비워도 시작하도록 하는 기본값. 운영에서는 쓰지 않는다(비면 시작을 거부).
const DEV_DEFAULT_TERMS_VERSION = 'dev-1';
const DEV_DEFAULT_PRIVACY_VERSION = 'dev-1';
const CONSENT_VERSION_PATTERN = /^[A-Za-z0-9._-]{1,32}$/;
// 앱 버전(`x.y.z`). 마디마다 6자리까지만 받는다(앱의 정수 비교가 넘치지 않게).
const MIN_APP_VERSION_PATTERN = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
// 배포 환경의 Supabase 주소: https://로 시작하고 호스트가 있으며 공백이 없다(대소문자 무관).
const SUPABASE_HTTPS_URL = /^https:\/\/[^\s/?#]+\S*$/i;

// https로 시작하고 호스트가 있으며 공백이 없는 주소(OAuth 돌아올 주소의 바탕).
const HTTPS_URL = SUPABASE_HTTPS_URL;

// 이 API의 공개 주소: https, 호스트가 있고 공백이 없으며 경로가 있어도 슬래시로 끝나지 않는다.
const API_PUBLIC_BASE_URL_PATTERN =
  /^https:\/\/[^\s/?#]+(?:\/[^\s?#]*[^\s/?#])?$/;
// 스토어 주소: https, 공백 없음, 2048자 이하.
const STORE_URL_PATTERN = /^https:\/\/\S{1,2040}$/;

const isProduction = (env: Env) => env.NODE_ENV === 'production';
// 스테이징과 운영은 둘 다 NODE_ENV=production이라 DEPLOY_ENV로 가른다(어느 쪽인지의 유일한 기준).
const isProductionDeploy = (env: Env) => env.DEPLOY_ENV === 'production';
// 개발·테스트에서는 비어도 되지만, 값을 적었다면 잘못된 값을 시작할 때 알아야 한다.
const isProductionOrGiven =
  (
    key:
      | 'PAYOUT_ACCOUNT_KEY'
      | 'PAYMENT_WEBHOOK_SECRET'
      | 'TRACKING_FINGERPRINT_KEY',
  ) =>
  (env: Env) =>
    isProduction(env) || !!env[key];

// 운영에서 켜 둔 플랫폼이 있으면 토큰을 봉할 키가 반드시 있어야 한다. 값을 적었다면 개발에서도 형식을 검사한다.
const needsSnsTokenKey = (env: Env) =>
  !!env.SNS_TOKEN_KEY ||
  (isProduction(env) &&
    Array.isArray(env.SNS_PLATFORMS_ENABLED) &&
    env.SNS_PLATFORMS_ENABLED.length > 0);

// 실제 SNS 어댑터가 하나라도 켜져 있나(연결·콜백은 SNS_CONNECT_ADAPTER, 지표는 PLATFORM_METRICS_ADAPTER가 고른다).
const hasRealSnsAdapter = (env: Env) =>
  env.SNS_CONNECT_ADAPTER === 'real' || env.PLATFORM_METRICS_ADAPTER === 'real';

const isProductionWithRealPlaceSearch = (env: Env) =>
  isProduction(env) && env.PLACE_SEARCH_ADAPTER === 'real';

// 운영에서 관리자 웹을 켜면 IP 목록과 TOTP 키가 반드시 있어야 한다(설계 R6·R11).
const isProductionWithAdminWeb = (env: Env) =>
  isProduction(env) && env.ADMIN_WEB_ENABLED === 'on';

export class Env {
  @Expose()
  @IsIn(['development', 'test', 'production'])
  NODE_ENV!: 'development' | 'test' | 'production';

  // 이 서버가 스테이징인지 운영인지. 둘 다 NODE_ENV=production이라 따로 둔다. NODE_ENV=production이면 반드시 적어야 하고
  // (어느 쪽인지 모르는 채로 뜨지 않게) 개발·시험에서는 비워도 된다. 가짜 연동 허용(ALLOW_FAKE_ADAPTERS)·오류 추적(SENTRY_DSN)의 기준이다.
  @Expose()
  @ValidateIf((env: Env) => isProduction(env) || !!env.DEPLOY_ENV)
  @IsIn(['staging', 'production'], {
    message:
      'DEPLOY_ENV는 staging 또는 production이어야 해요(NODE_ENV=production이면 반드시 적어야 해요).',
  })
  DEPLOY_ENV?: 'staging' | 'production';

  // 스테이징에서만 가짜(fake) 연동을 허용할 어댑터 키 이름(쉼표 구분, 예: PAYMENT_ADAPTER,PAYOUT_ADAPTER). 목록 밖의 fake는 그대로 거부한다.
  // DEPLOY_ENV=staging이 아니면 값이 있기만 해도 시작을 거부한다(아래 loadEnv). 모르는 키 이름은 assertNoFakesInProduction이 거부한다.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseAllowFakeAdapters(value))
  ALLOW_FAKE_ADAPTERS: string[] = [];

  @Expose()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  // 빈 값은 연결이 시작된 뒤에야 알아보기 어려운 오류로 드러나므로 시작할 때 거부한다.
  @Expose()
  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @Expose()
  @IsString()
  @IsNotEmpty()
  DIRECT_URL!: string;

  // 끝의 /를 지운다. 남기면 토큰 issuer와 JWKS 주소가 어긋나 모든 요청이 거절된다.
  @Expose()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\/+$/, '') : value,
  )
  @IsString()
  @IsNotEmpty()
  SUPABASE_URL!: string;

  // 이 프로젝트의 Supabase는 비대칭 키(ES256)로 토큰을 서명하고 JWKS로 검증하므로 필수가 아니다.
  @Expose()
  @IsOptional()
  @IsString()
  SUPABASE_JWT_SECRET?: string;

  // 모든 RLS를 우회하는 키라 서버 밖으로 나가면 안 된다. Storage가 쓴다.
  // 개발·테스트에서는 비어도 시작하고(Storage를 쓸 때 오류), 운영에서는 비면 시작을 거부한다.
  @Expose()
  @ValidateIf((env: Env) => env.NODE_ENV === 'production')
  @IsString()
  @IsNotEmpty()
  SUPABASE_SERVICE_ROLE_KEY?: string;

  // 푸시 알림 어댑터. real은 FCM HTTP v1을 쓰며 서비스 계정 키(FCM_SERVICE_ACCOUNT_JSON)가 필수라 비면 시작을 거부한다.
  // 운영에서 fake면 assertNoFakesInProduction이 시작을 거부한다.
  @Expose()
  @IsIn(['fake', 'real'])
  PUSH_ADAPTER!: 'fake' | 'real';

  // FCM 서비스 계정 키 파일의 내용(JSON 한 덩어리). 개인 키가 들어 있으니 서버 밖으로 나가면 안 된다. 로그·응답에 넣지 않는다.
  // 값의 형식은 어댑터를 만들 때(IntegrationsModule) 검사해 잘못되면 시작을 거부한다.
  @Expose()
  @RequiredWhenReal('PUSH_ADAPTER')
  FCM_SERVICE_ACCOUNT_JSON?: string;

  // 가게 링크 분석 어댑터. real은 공개 페이지의 Open Graph 제목·설명만 읽고 키가 필요 없다(docs/integrations/store-link.md).
  // 운영에서 fake면 assertNoFakesInProduction이 시작을 거부한다.
  @Expose()
  @IsIn(['fake', 'real'])
  STORE_LINK_ADAPTER!: 'fake' | 'real';

  // real 어댑터가 내려받아도 되는 호스트(쉼표 구분, 정확히 같은 이름만). 비우면 기본 목록이다.
  // 잘못된 항목(와일드카드·IP·포트)은 IntegrationsModule이 만들 때 시작을 거부한다.
  @Expose()
  @IsOptional()
  @IsString()
  STORE_LINK_ALLOWED_HOSTS?: string;

  // AI 초안(CONTENT_DRAFT) 기능은 AI 제작 폐기(2026-12-03)로 서버에서 지웠다(2026-12-06). 어댑터 키도 없다.
  // 옛 배포 설정에 CONTENT_DRAFT_ADAPTER가 남아 있어도 읽지 않고 무시한다(운영 가짜 검사에 걸리지 않는다).

  // 결제·송금·조회수·인스타그램·운영자 알림 어댑터. 개발에서는 값이 없으면 fake다.
  @Expose()
  @IsIn(['fake', 'real'])
  PAYMENT_ADAPTER!: 'fake' | 'real';

  @Expose()
  @IsIn(['fake', 'real'])
  PAYOUT_ADAPTER!: 'fake' | 'real';

  @Expose()
  @IsIn(['fake', 'real'])
  VIEW_COUNT_ADAPTER!: 'fake' | 'real';

  @Expose()
  @IsIn(['fake', 'real'])
  INSTAGRAM_ADAPTER!: 'fake' | 'real';

  @Expose()
  @IsIn(['fake', 'real'])
  OPERATOR_ALERT_ADAPTER!: 'fake' | 'real';

  // 네이버 지역 검색으로 가게를 찾는 어댑터. 개발에서는 값이 없으면 fake다.
  @Expose()
  @IsIn(['fake', 'real'])
  PLACE_SEARCH_ADAPTER!: 'fake' | 'real';

  // SNS 성과 트래킹: 지표 읽기·계정 연결 어댑터. 개발에서는 값이 없으면 fake다(3단계가 real을 만든다).
  @Expose()
  @IsIn(['fake', 'real'])
  PLATFORM_METRICS_ADAPTER!: 'fake' | 'real';

  @Expose()
  @IsIn(['fake', 'real'])
  SNS_CONNECT_ADAPTER!: 'fake' | 'real';

  // 네이버 블로그 RSS를 읽는 어댑터(대표 게시물 사진 후보). 개발에서는 값이 없으면 fake다.
  // 실제 RSS는 키가 필요 없어 운영 필수 키 검사는 없다.
  @Expose()
  @IsIn(['fake', 'real'])
  BLOG_FEED_ADAPTER!: 'fake' | 'real';

  // 유튜브 쇼츠 조회수·채널을 읽는 어댑터(YouTube Data API v3). 개발에서는 값이 없으면 fake다.
  // real이면 YOUTUBE_API_KEY가 필요하다(없으면 loadEnv가 거부). 운영에서 fake면 assertNoFakesInProduction이 시작을 거부한다.
  @Expose()
  @IsIn(['fake', 'real'])
  YOUTUBE_STATS_ADAPTER!: 'fake' | 'real';

  // YouTube Data API 키. 쿼리에 실려 나가므로 로그·오류·응답에 되풀이하지 않는다.
  @Expose()
  @IsOptional()
  @IsString()
  YOUTUBE_API_KEY?: string;

  // 글(블로그·티스토리·인스타)에서 장소 정보를 읽는 어댑터(게시글-가게 맞추기). 개발에서는 값이 없으면 fake다.
  // 실제 어댑터는 아직 없어 운영에서 fake면 시작을 거부하고, real은 모듈이 만들 때 거부한다.
  @Expose()
  @IsIn(['fake', 'real'])
  POST_PLACE_REF_ADAPTER!: 'fake' | 'real';

  // 인증번호 문자를 보내는 어댑터(Supabase Send SMS Hook이 부른다). 개발에서는 값이 없으면 fake다(문자를 보내지 않는다).
  // 실제 문자 업체 어댑터는 아직 없어 운영에서 fake면 시작을 거부하고, real은 모듈이 만들 때 거부한다.
  @Expose()
  @IsIn(['fake', 'real'])
  SMS_ADAPTER!: 'fake' | 'real';

  // 인증 계정을 지우는 어댑터(탈퇴). 개발에서는 값이 없으면 fake다(Supabase의 계정을 지우지 않는다).
  // real은 SUPABASE_SERVICE_ROLE_KEY를 쓰며, 이 키는 운영에서 이미 필수다.
  @Expose()
  @IsIn(['fake', 'real'])
  AUTH_ADMIN_ADAPTER!: 'fake' | 'real';

  // Send SMS Hook 서명 비밀값(`v1,whsec_<base64>`, Supabase 대시보드가 만든다). SMS_ADAPTER=real이면 필수라 비면 시작을 거부한다.
  // fake일 때 비어 있으면 훅이 모든 요청을 거절한다(서명을 확인할 수 없으니). 로그·응답에 넣지 않는다.
  @Expose()
  @RequiredWhenReal('SMS_ADAPTER')
  SEND_SMS_HOOK_SECRET?: string;

  // 연결·조회수 읽기를 켜 둘 플랫폼(쉼표 구분). 2단계가 이 게이트를 읽기·제출 경로에 연결한다.
  // 1단계에서는 운영의 SNS_TOKEN_KEY 필수 조건에만 쓰고, 비어 있어도 읽기 경로는 막지 않는다.
  // 알 수 없는 이름이 하나라도 있으면 시작을 거부한다(오타가 조용히 "꺼짐"이 되지 않게).
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseSnsPlatformsEnabled(value))
  @IsIn(KNOWN_SNS_PLATFORMS as string[], {
    each: true,
    message: 'SNS_PLATFORMS_ENABLED에는 알려진 SNS 플랫폼 이름만 쓸 수 있어요.',
  })
  // 개발·시험(NODE_ENV가 production이 아님)에서 키가 아예 없으면 INSTAGRAM만 켠 것으로 본다(loadEnv가 채운다).
  // 빈 문자열은 일부러 닫은 것이라 빈 목록 그대로 둔다. 운영·스테이징은 명시해야 한다.
  SNS_PLATFORMS_ENABLED: string[] = [];

  // SNS 토큰 AES-256-GCM 키(32바이트 base64). PAYOUT_ACCOUNT_KEY와 다른 값이어야 한다.
  // 운영에서는 SNS_PLATFORMS_ENABLED가 비어 있지 않으면 필수이고, 값이 있으면 형식을 검사한다.
  // 없으면 이 키가 필요한 코드가 쓰이는 순간 오류가 난다.
  @Expose()
  @ValidateIf(needsSnsTokenKey)
  @IsString()
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message: 'SNS_TOKEN_KEY는 32바이트를 base64로 인코딩한 값이어야 해요.',
  })
  SNS_TOKEN_KEY?: string;

  // 인스타그램(Instagram API with Instagram Login)의 앱 ID·시크릿. Meta App ID가 아니라 앱 관리 화면
  // "Instagram 로그인으로 API 설정"에 있는 값이다. 해제·삭제 콜백(signed_request) 검증도 이 시크릿으로 한다.
  // 값이 필요한 순간(real 어댑터를 만들 때)의 검사는 모듈 팩토리가, 운영의 시작 검사는 아래 loadEnv가 한다. 로그·응답에 넣지 않는다.
  @Expose()
  @IsOptional()
  @IsString()
  INSTAGRAM_APP_ID?: string;

  @Expose()
  @IsOptional()
  @IsString()
  INSTAGRAM_APP_SECRET?: string;

  // OAuth가 돌아올 주소의 바탕(https). redirect_uri = {이 값}/sns/oauth/instagram/callback.
  @Expose()
  @IsOptional()
  @IsString()
  SNS_OAUTH_REDIRECT_BASE_URL?: string;

  // 이 API가 밖에서 보이는 주소(끝 슬래시 없이). Meta 데이터 삭제 콜백이 돌려주는 상태 조회 주소를 만드는 데만 쓴다.
  // 개발·시험에서는 비어도 시작한다. 운영에서는 필수다: 블로그 추적 링크(/t/코드)의 공개 주소가 이 값으로 만들어지고,
  // 비면 크리에이터에게 링크가 보이지 않아 클릭 수당이 0이 된다. 메시지에 값을 되풀이하지 않는다.
  @Expose()
  @ValidateIf((env: Env) => isProduction(env) || !!env.API_PUBLIC_BASE_URL)
  @IsString()
  @IsNotEmpty()
  // https 주소이고 끝이 슬래시가 아니어야 한다: 스킴이 없거나 슬래시가 겹치면 크리에이터가 글에 넣는 추적 링크가 깨진다.
  @Matches(API_PUBLIC_BASE_URL_PATTERN, {
    message:
      'API_PUBLIC_BASE_URL은 https://로 시작하고 끝에 슬래시가 없는 주소여야 해요.',
  })
  API_PUBLIC_BASE_URL?: string;

  // 네이버 검색 API를 어디서 받았는지: 개발자센터 오픈 API(openapi) 또는 NAVER API HUB(apihub). 호출 주소와 헤더 이름이 다르다.
  @Expose()
  @IsIn(['openapi', 'apihub'])
  NAVER_SEARCH_API: 'openapi' | 'apihub' = 'openapi';

  // 네이버 검색 API 키. 운영에서 PLACE_SEARCH_ADAPTER=real이면 필수라 비면 시작을 거부한다.
  // 개발에서 real인데 비면 서버는 시작하고, 검색할 때 오류가 난다(PAYOUT_ACCOUNT_KEY와 같은 방식). 로그·응답에 넣지 않는다.
  @Expose()
  @ValidateIf(isProductionWithRealPlaceSearch)
  @IsString()
  @IsNotEmpty()
  NAVER_SEARCH_CLIENT_ID?: string;

  @Expose()
  @ValidateIf(isProductionWithRealPlaceSearch)
  @IsString()
  @IsNotEmpty()
  NAVER_SEARCH_CLIENT_SECRET?: string;

  // 작업 큐(BullMQ)가 쓰는 Redis. 운영이 아니면 로컬 Docker Redis가 기본이다.
  @Expose()
  @Transform(
    ({ value, obj }: { value: unknown; obj: Record<string, unknown> }) =>
      (value === undefined || value === '') && obj.NODE_ENV !== 'production'
        ? 'redis://127.0.0.1:6379'
        : value,
  )
  @IsString()
  @IsNotEmpty()
  REDIS_URL!: string;

  // 작업 큐의 작업자(작업을 꺼내 실행하는 쪽)를 이 프로세스에서 켤지. 서버는 on이다.
  // 운영 명령(yarn ops)은 작업을 올리기만 하고 실행하지 않아야 해서, ops-main이 시작 전에 off로 맞춘다.
  @Expose()
  @IsOptional()
  @IsIn(['on', 'off'])
  JOBS_WORKER?: 'on' | 'off';

  // 운영자 알림 메일 서비스(Resend)의 API 키. OPERATOR_ALERT_ADAPTER=real이면 필수라 비면 시작을 거부한다. 로그·응답에 넣지 않는다.
  @Expose()
  @RequiredWhenReal('OPERATOR_ALERT_ADAPTER')
  RESEND_API_KEY?: string;

  // 운영자 알림 메일의 보내는 주소(인증된 도메인의 주소, 예: `Cora <alerts@example.com>`). OPERATOR_ALERT_ADAPTER=real이면 필수.
  @Expose()
  @RequiredWhenReal('OPERATOR_ALERT_ADAPTER')
  OPERATOR_ALERT_FROM?: string;

  // 운영자 알림을 받을 주소(쉼표로 여러 개). 운영에서와 OPERATOR_ALERT_ADAPTER=real일 때 필수다.
  @Expose()
  @ValidateIf(
    (env: Env) => isProduction(env) || env.OPERATOR_ALERT_ADAPTER === 'real',
  )
  @IsString()
  @IsNotEmpty()
  OPERATOR_EMAIL?: string;

  // 오류 추적(Sentry)의 DSN. 비어 있으면 오류를 어디에도 보내지 않는다(개발·시험·스테이징). DEPLOY_ENV=production이면 필수라 비면 시작을 거부한다.
  // 스테이징(DEPLOY_ENV=staging)은 DSN 전에도 떠야 하므로 비어도 시작하고 경고만 남긴다(errorReporterStartupWarnings).
  // 값에는 프로젝트 공개 키가 들어 있어 로그·응답에 넣지 않는다. 값을 적었다면 모양을 검사하되 틀린 값은 메시지에 되풀이하지 않는다.
  // Sentry의 environment 태그는 DEPLOY_ENV 값을 쓴다(따로 환경 이름 키를 두지 않는다: 기준이 둘이면 어긋난다).
  @Expose()
  @ValidateIf((env: Env) => isProductionDeploy(env) || !!env.SENTRY_DSN)
  @IsString()
  @IsNotEmpty({ message: 'DEPLOY_ENV=production이면 SENTRY_DSN이 필요해요.' })
  @Matches(/^https:\/\/[^\s@/]+@[^\s/]+\/\d+$/, {
    message:
      'SENTRY_DSN은 https://<공개키>@<호스트>/<프로젝트 번호> 모양이어야 해요.',
  })
  SENTRY_DSN?: string;

  // 계좌번호 AES-256-GCM 키(32바이트 base64). 없으면 이 키가 필요한 코드가 쓰이는 순간 오류가 난다.
  @Expose()
  @ValidateIf(isProductionOrGiven('PAYOUT_ACCOUNT_KEY'))
  @IsString()
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message: 'PAYOUT_ACCOUNT_KEY는 32바이트를 base64로 인코딩한 값이어야 해요.',
  })
  PAYOUT_ACCOUNT_KEY?: string;

  // 결제 통지 서명(HMAC-SHA256) 비밀값. 값이 있으면 32자 이상이어야 하고, 없으면 이 값이 필요한 코드가 쓰이는 순간 오류가 난다.
  @Expose()
  @ValidateIf(isProductionOrGiven('PAYMENT_WEBHOOK_SECRET'))
  @IsString()
  @IsNotEmpty()
  @MinLength(32)
  PAYMENT_WEBHOOK_SECRET?: string;

  // 블로그 추적 링크 클릭의 기기 지문(HMAC)을 만드는 서버 키. 운영에서는 필수이고(32자 이상), 개발·시험에서 비우면 코드의 고정 개발 값을 쓴다.
  // 그 개발 값은 공개되어 있어 운영에서 쓰면 지문이 추측 가능해지므로, 운영은 키가 없으면 시작을 거부한다. 로그·응답에 넣지 않는다.
  @Expose()
  @ValidateIf(isProductionOrGiven('TRACKING_FINGERPRINT_KEY'))
  @IsString()
  @IsNotEmpty()
  @MinLength(32)
  TRACKING_FINGERPRINT_KEY?: string;

  // 수수료율(%). 수수료는 Math.floor(상한 × 수수료율 / 100)이다.
  @Expose()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  FEE_RATE_STORE_OFFER: number = 10;

  @Expose()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  FEE_RATE_BID: number = 10;

  // 수동 시험에서 시각을 며칠 앞당긴다. 개발에서만 효과가 있고, 운영에서 0이 아니면 시작을 거부한다.
  @Expose()
  @Type(() => Number)
  @IsInt()
  FAKE_CLOCK_OFFSET_DAYS: number = 0;

  // 서버 앞에 있는 프록시의 수. 요청 IP(보안 로그, IP별 요청 수 제한)는 X-Forwarded-For의 오른쪽에서 이 수만큼만 믿는다.
  // 0이면 헤더를 믿지 않고 연결 주소를 쓴다: 프록시가 없는데 값을 올리면 누구나 IP를 속여 제한을 피한다.
  // 호스팅 프록시 뒤에 두는 운영·스테이징에서는 그 수(보통 1)를 적어야 모든 요청이 한 IP로 보이지 않는다.
  @Expose()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY_HOPS: number = 0;

  // 납품 확인 후 지급(회의 11-23 협업 규칙)의 스위치. 끄면 링크 제출이 확인 행을 만들지 않고 제공 혜택만은 옛 길(제출 즉시 SETTLED)로 돌아간다.
  // enableImplicitConversion이 글자 'false'를 참으로 바꾸므로 변환 전의 원래 값(obj)을 읽는다. 알 수 없는 값은 검증에서 거절한다.
  @Expose()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj.DELIVERY_CONFIRMATION_ENABLED;
    if (raw === 'true' || raw === true) return true;
    if (raw === 'false' || raw === false) return false;
    return raw;
  })
  @IsBoolean()
  DELIVERY_CONFIRMATION_ENABLED: boolean = true;

  // 협업 면책 한 줄(설계 7.1, R16). 법 문구는 바뀔 가능성이 커서 앱을 다시 빌드하지 않고 바꾸도록 환경 값으로 둔다.
  // 없거나 공백뿐이면 기본 문구를 쓴다(앱에 빈 줄을 보내지 않는다). 앞뒤 공백은 뗀다.
  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null) return COLLAB_DISCLAIMER_DEFAULT;
    if (typeof value !== 'string') return value;
    return value.trim() === '' ? COLLAB_DISCLAIMER_DEFAULT : value.trim();
  })
  @IsString()
  @IsNotEmpty()
  COLLAB_DISCLAIMER_TEXT: string = COLLAB_DISCLAIMER_DEFAULT;

  // 이용약관·개인정보 처리방침의 현재 버전 이름(문서를 바꿀 때 소유자가 바꾼다). 동의 기록이 이 값과 정확히 같아야 동의한 것으로 본다.
  // 개발·시험에서는 비워도 기본값으로 시작하고, 운영에서는 비면 시작을 거부한다. 로그·DB에 남기므로 짧은 영숫자·점·밑줄·하이픈만 쓴다.
  @Expose()
  @IsString()
  @Matches(CONSENT_VERSION_PATTERN, {
    message: 'TERMS_VERSION은 영문·숫자·점·밑줄·하이픈 1~32자여야 해요.',
  })
  TERMS_VERSION!: string;

  @Expose()
  @IsString()
  @Matches(CONSENT_VERSION_PATTERN, {
    message: 'PRIVACY_VERSION은 영문·숫자·점·밑줄·하이픈 1~32자여야 해요.',
  })
  PRIVACY_VERSION!: string;

  // 가입 때 만 14세 이상 확인을 받을지(소유자 결정 13, 법률 확인 전이라 기본은 받는다).
  // enableImplicitConversion이 글자 'false'를 참으로 바꾸므로 변환 전의 원래 값(obj)을 읽는다. 알 수 없는 값은 검증에서 거절한다.
  @Expose()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj.REQUIRE_AGE_14;
    if (raw === undefined || raw === null || raw === '') return true;
    if (raw === 'true' || raw === true) return true;
    if (raw === 'false' || raw === false) return false;
    return raw;
  })
  @IsBoolean()
  REQUIRE_AGE_14: boolean = true;

  // 지원하는 최소 앱 버전(`x.y.z`). 앱이 이보다 낮으면 "업데이트가 필요해요" 화면만 보인다(공통 모델 18장, 출시 설계 4장).
  // 비우면 강제 업데이트가 없다. 개발·시험·운영 모두 선택이다(소유자가 출시 때 정한다: docs/launch/launch-checklist.md 11번).
  // 숫자 세 마디만 받는다. 빌드 번호(`+1`)나 접미사(`-beta`)를 허용하면 앱과 서버가 서로 다르게 읽어 모두를 잠그거나 아무도 안 잠글 수 있다.
  @Expose()
  @ValidateIf((env: Env) => !!env.MIN_APP_VERSION)
  @IsString()
  @Matches(MIN_APP_VERSION_PATTERN, {
    message: 'MIN_APP_VERSION은 1.2.3처럼 숫자 세 마디여야 해요.',
  })
  MIN_APP_VERSION?: string;

  // 업데이트 화면의 "업데이트하기" 버튼이 여는 스토어 주소. 스토어에 앱을 올린 뒤 값을 채운다.
  // 비우면 앱은 단추 없이 안내만 보인다. 외부 앱으로 열리는 주소라 https만 받는다.
  @Expose()
  @ValidateIf((env: Env) => !!env.APP_STORE_URL)
  @IsString()
  @Matches(STORE_URL_PATTERN, {
    message: 'APP_STORE_URL은 https로 시작하는 주소여야 해요.',
  })
  APP_STORE_URL?: string;

  @Expose()
  @ValidateIf((env: Env) => !!env.PLAY_STORE_URL)
  @IsString()
  @Matches(STORE_URL_PATTERN, {
    message: 'PLAY_STORE_URL은 https로 시작하는 주소여야 해요.',
  })
  PLAY_STORE_URL?: string;

  // 요청 수 제한(분당). 값은 소유자가 정했다(결정 16). 통신사 공용 IP(CGNAT)에서 여러 사용자가 한 IP를 쓰므로 IP 기준은 넉넉하다.
  // 로그인한 요청은 IP가 아니라 사용자 ID로 따로 센다.
  @Expose()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_IP_PER_MIN: number = 600;

  @Expose()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_USER_PER_MIN: number = 120;

  // 운영자 전용 관리자 웹(/admin)의 스위치. 공격면이 늘어나므로 켜겠다고 적었을 때만 연다.
  @Expose()
  @IsIn(['on', 'off'])
  ADMIN_WEB_ENABLED: 'on' | 'off' = 'off';

  // 관리자 웹에 들어올 수 있는 IP·CIDR(쉼표 구분). 해석은 admin/admin/admin-ip.ts가 한다.
  // 운영에서 켰는데 비어 있으면 시작을 거부한다: 모두 허용은 *를 직접 적어 의식적으로 고르게 한다(설계 R6).
  // 공백뿐인 값이 "적었다"로 통과하지 않도록 앞뒤 공백을 뗀다.
  @Expose()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf(isProductionWithAdminWeb)
  @IsString()
  @IsNotEmpty()
  ADMIN_WEB_ALLOWED_IPS?: string;

  // 운영자 TOTP 비밀을 봉하는 AES-256-GCM 키(32바이트 base64). 다른 봉인 키와 다른 값이어야 한다.
  // 운영에서 켰으면 필수이고, 값을 적었다면 개발에서도 형식을 검사한다(SNS_TOKEN_KEY와 같은 방식).
  @Expose()
  @ValidateIf(
    (env: Env) => isProductionWithAdminWeb(env) || !!env.ADMIN_TOTP_KEY,
  )
  @IsString()
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message: 'ADMIN_TOTP_KEY는 32바이트를 base64로 인코딩한 값이어야 해요.',
  })
  ADMIN_TOTP_KEY?: string;
}

// process.env에는 PATH 같은 무관한 키가 많아서, Env에 선언한 키만 골라 검증한다.
export function loadEnv(rawInput: Record<string, unknown>): Env {
  const raw = { ...rawInput };
  // 빈 값을 Number('')가 0으로 바꾸면 "수수료 0%", "시계 0일"처럼 의도하지 않은 값이 된다. 없는 값으로 보고 기본값을 쓴다.
  for (const key of BLANK_MEANS_DEFAULT_KEYS) {
    if (raw[key] === '' || raw[key] === null) delete raw[key];
  }
  if (raw.NODE_ENV !== 'production') {
    const isEmpty = (v: unknown) => v === undefined || v === null || v === '';
    for (const key of DEV_DEFAULT_ADAPTER_KEYS) {
      if (isEmpty(raw[key])) raw[key] = 'fake';
    }
    if (isEmpty(raw.REDIS_URL)) raw.REDIS_URL = DEV_DEFAULT_REDIS_URL;
    if (isEmpty(raw.TERMS_VERSION))
      raw.TERMS_VERSION = DEV_DEFAULT_TERMS_VERSION;
    if (isEmpty(raw.PRIVACY_VERSION)) {
      raw.PRIVACY_VERSION = DEV_DEFAULT_PRIVACY_VERSION;
    }
  }
  // 개발에서 인스타그램 연결이 되는 지금 동작을 지키려는 기본값. 값이 없을 때(undefined)만 채운다.
  if (
    raw.NODE_ENV !== 'production' &&
    raw.SNS_PLATFORMS_ENABLED === undefined
  ) {
    raw.SNS_PLATFORMS_ENABLED = 'INSTAGRAM';
  }
  const env = plainToInstance(Env, raw, {
    excludeExtraneousValues: true,
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  const lines = errors.map(
    (e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
  );
  // DEPLOY_ENV가 있는데 NODE_ENV가 production이 아니면 시작을 거부한다. 배포 환경(스테이징·운영)이라고 밝힌 서버가
  // 운영 안전장치(가짜 어댑터 거부, 개발용 결제 승인 라우트 닫기, /docs 끄기 등)를 모두 끈 채 뜨는 길을 막는다.
  // 운영 env 파일을 .env.example에서 복사해 NODE_ENV=development가 남는 실수가 대표적이다. 배포 워크플로가 NODE_ENV도 직접 고정한다.
  if (!!env.DEPLOY_ENV && env.NODE_ENV !== 'production') {
    lines.push(
      'NODE_ENV: DEPLOY_ENV가 있으면 NODE_ENV는 production이어야 해요(배포 환경에서는 운영 안전장치가 꺼지지 않게).',
    );
  }
  // 배포 환경(스테이징·운영)의 Supabase 주소는 https여야 한다. http면 토큰 검증용 키 묶음(JWKS)과 서비스 키를 실은 Storage 호출이
  // 평문으로 나가고, 중간에서 바꿔치기한 키로 가짜 토큰이 통과할 수 있다. 개발·시험(DEPLOY_ENV 없음)은 로컬 주소를 쓸 수 있어 검사하지 않는다.
  // 값에는 프로젝트 주소가 들어 있어 틀린 값은 메시지에 되풀이하지 않는다. 빈 값은 위의 IsNotEmpty가 이미 거부했다.
  if (
    !!env.DEPLOY_ENV &&
    typeof env.SUPABASE_URL === 'string' &&
    env.SUPABASE_URL !== '' &&
    !SUPABASE_HTTPS_URL.test(env.SUPABASE_URL)
  ) {
    lines.push(
      'SUPABASE_URL: DEPLOY_ENV가 있으면 https://로 시작하는 주소여야 해요.',
    );
  }
  // 운영에서 시각이 어긋나면 기한과 정산이 틀어지므로, 값이 0이 아니면 시작을 거부한다.
  if (env.NODE_ENV === 'production' && env.FAKE_CLOCK_OFFSET_DAYS !== 0) {
    lines.push('FAKE_CLOCK_OFFSET_DAYS: 운영에서는 0이어야 해요.');
  }
  // 가짜 연동 허용 목록은 스테이징에서만 받는다. 운영에서는 값이 있기만 해도 거부한다(운영 설정에 실수로 남은 허용이 가짜 결제를 켜지 않게).
  // 파싱한 목록이 아니라 받은 값 그대로 본다: 쉼표·공백뿐인 값(" , ")도 운영 설정에 남은 흔적이라 "값이 있기만 해도" 거부한다.
  // 빈 문자열은 위에서 이미 "없음"으로 지웠다.
  const allowGiven =
    raw.ALLOW_FAKE_ADAPTERS !== undefined && raw.ALLOW_FAKE_ADAPTERS !== null;
  if (
    (allowGiven || env.ALLOW_FAKE_ADAPTERS.length > 0) &&
    env.DEPLOY_ENV !== 'staging'
  ) {
    lines.push(
      env.DEPLOY_ENV === 'production'
        ? 'ALLOW_FAKE_ADAPTERS: DEPLOY_ENV=production에서는 비어 있어야 해요.'
        : 'ALLOW_FAKE_ADAPTERS: DEPLOY_ENV=staging일 때만 쓸 수 있어요.',
    );
  }
  // 키를 나눈 뜻은 한쪽이 새도 다른 쪽 비밀이 안전한 것이다. 운영에서 같은 값이면 그 뜻이 사라지므로 시작을 거부한다.
  if (
    env.NODE_ENV === 'production' &&
    !!env.SNS_TOKEN_KEY &&
    env.SNS_TOKEN_KEY === env.PAYOUT_ACCOUNT_KEY
  ) {
    lines.push(
      'SNS_TOKEN_KEY: SNS_TOKEN_KEY는 PAYOUT_ACCOUNT_KEY와 다른 값이어야 해요.',
    );
  }
  // 실제 SNS 구현은 인스타그램뿐이다. 틱톡·스레드를 켠 채 real이면 연결·읽기가 닿을 곳이 없으므로 시작을 거부한다.
  // 개발에서도 거부한다: real을 고른 사람이 조용히 가짜가 아닌 빈 구현으로 도는 길을 막는다.
  if (
    hasRealSnsAdapter(env) &&
    Array.isArray(env.SNS_PLATFORMS_ENABLED) &&
    env.SNS_PLATFORMS_ENABLED.some((p) => p === 'TIKTOK' || p === 'THREADS')
  ) {
    lines.push(
      'SNS_PLATFORMS_ENABLED: SNS 어댑터가 real이면 TIKTOK·THREADS를 켤 수 없어요(실제 연동은 인스타그램만 있어요).',
    );
  }
  // 실제 유튜브 읽기는 API 키가 있어야 한다. 개발에서도 거부한다: 키 없이 real을 고른 채 첫 호출에서야 실패하는 길을 막는다.
  // 값은 메시지에 되풀이하지 않는다.
  if (env.YOUTUBE_STATS_ADAPTER === 'real' && !env.YOUTUBE_API_KEY) {
    lines.push('YOUTUBE_API_KEY: YOUTUBE_STATS_ADAPTER가 real이면 필요해요.');
  }
  // 운영에서 실제 인스타그램을 켜면 앱 키·돌아올 주소·토큰 봉인 키·밖에서 보이는 주소가 모두 있어야 한다.
  // 값은 메시지에 되풀이하지 않는다(시크릿이 로그에 남지 않게). SNS_TOKEN_KEY는 위 필수 검사가 이미 말한다.
  if (
    isProduction(env) &&
    hasRealSnsAdapter(env) &&
    Array.isArray(env.SNS_PLATFORMS_ENABLED) &&
    env.SNS_PLATFORMS_ENABLED.includes('INSTAGRAM')
  ) {
    // API_PUBLIC_BASE_URL은 운영 필수라 위 검증이 이미 말한다.
    for (const key of ['INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET'] as const) {
      if (!env[key]) {
        lines.push(`${key}: 운영에서 실제 인스타그램을 켜면 필요해요.`);
      }
    }
    if (!env.SNS_OAUTH_REDIRECT_BASE_URL) {
      lines.push(
        'SNS_OAUTH_REDIRECT_BASE_URL: 운영에서 실제 인스타그램을 켜면 필요해요.',
      );
    } else if (!HTTPS_URL.test(env.SNS_OAUTH_REDIRECT_BASE_URL)) {
      lines.push(
        'SNS_OAUTH_REDIRECT_BASE_URL: https://로 시작하는 주소여야 해요.',
      );
    }
  }
  if (lines.length > 0) {
    throw new Error(`환경변수가 올바르지 않아요.\n${lines.join('\n')}`);
  }
  return env;
}

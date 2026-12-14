// e2e가 개발 DB(public)에 쓰지 않도록, scripts/with-test-db.js를 거쳤을 때만 실행한다.
// 그 실행기가 api/.env의 TEST_DIRECT_URL을 DATABASE_URL/DIRECT_URL로 옮겨 cora_test를 쓰게 한다.
if (process.env.CORA_TEST_DB !== '1') {
  throw new Error(
    '테스트 DB 실행기를 거치지 않았어요. 개발 DB를 보호하려고 중단합니다. yarn test:e2e로 실행하세요.',
  );
}
process.env.NODE_ENV = 'test';
// 개발자 셸에 배포 환경 값이 있어도 시험이 흔들리지 않게 지운다(DEPLOY_ENV가 있으면 NODE_ENV=production을 요구해 시작을 거부한다).
delete process.env.DEPLOY_ENV;
delete process.env.ALLOW_FAKE_ADAPTERS;
process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.PUSH_ADAPTER = 'fake';
process.env.STORE_LINK_ADAPTER = 'fake';
process.env.PAYMENT_ADAPTER = 'fake';
process.env.PAYOUT_ADAPTER = 'fake';
process.env.VIEW_COUNT_ADAPTER = 'fake';
process.env.INSTAGRAM_ADAPTER = 'fake';
process.env.OPERATOR_ALERT_ADAPTER = 'fake';
// 개발 .env에 real과 키가 들어 있어도 e2e가 진짜 네이버를 부르거나 하루 한도를 쓰지 않게 고정한다.
process.env.PLACE_SEARCH_ADAPTER = 'fake';
process.env.PLATFORM_METRICS_ADAPTER = 'fake';
process.env.SNS_CONNECT_ADAPTER = 'fake';
// 개발 .env가 real이어도 e2e가 진짜 네이버 블로그 RSS를 부르거나 하루 한도를 쓰지 않게 고정한다.
process.env.BLOG_FEED_ADAPTER = 'fake';
// 개발 .env가 real이어도 e2e가 진짜 YouTube API 할당량을 쓰지 않게 고정한다.
process.env.YOUTUBE_STATS_ADAPTER = 'fake';
// 개발 .env에 무엇이 적혀 있어도 e2e는 가짜 글 읽기로 고정한다.
process.env.POST_PLACE_REF_ADAPTER = 'fake';
// 개발 .env에 무엇이 적혀 있어도 e2e는 문자를 보내지 않는 가짜로 고정한다.
process.env.SMS_ADAPTER = 'fake';
// 탈퇴가 실제 인증 계정을 지우지 않게 가짜로 고정한다.
process.env.AUTH_ADMIN_ADAPTER = 'fake';
// 개발 .env에 SENTRY_DSN이 있어도 e2e가 진짜 오류 추적으로 일부러 낸 500을 보내지 않게 지운다(SDK는 main.ts에서만 시작하지만 한 번 더 막는다).
delete process.env.SENTRY_DSN;
delete process.env.SENTRY_ENVIRONMENT;
// 테스트가 쓰는 값. 실제 비밀값이 아니다.
process.env.SEND_SMS_HOOK_SECRET = `v1,whsec_${Buffer.alloc(32, 3).toString('base64')}`;
process.env.PAYMENT_WEBHOOK_SECRET = 'test-payment-webhook-secret-0123456789';
process.env.PAYOUT_ACCOUNT_KEY = Buffer.alloc(32, 7).toString('base64');
// 인스타그램 연결이 새 SNS 연결 길(state 서명·토큰 봉하기)로 와서 시험용 키가 필요하다. PAYOUT_ACCOUNT_KEY와 다른 값이다.
process.env.SNS_TOKEN_KEY = Buffer.alloc(32, 9).toString('base64');
// 개발 .env에 무엇이 적혀 있어도 기본은 인스타그램만 켠다(개발 기본값과 같다). 다른 값이 필요한 시험은 앱을 만들기 전에 바꾼다.
process.env.SNS_PLATFORMS_ENABLED = 'INSTAGRAM';
// 요청 수 제한은 한 테스트 파일이 같은 사용자·같은 IP로 분당 수백 번 부르므로 사실상 끈다. 제한 자체는 hardening.e2e-spec이 작은 값으로 따로 시험한다.
process.env.RATE_LIMIT_IP_PER_MIN = '1000000';
process.env.RATE_LIMIT_USER_PER_MIN = '1000000';
// 약관 버전과 만 14세 확인은 개발 .env에 무엇이 적혀 있어도 시험이 같은 값으로 돌도록 고정한다.
process.env.TERMS_VERSION = 'dev-1';
process.env.PRIVACY_VERSION = 'dev-1';
process.env.REQUIRE_AGE_14 = 'true';

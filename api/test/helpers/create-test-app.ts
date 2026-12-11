import type { Server } from 'http';
import { INestApplication, Type } from '@nestjs/common';
import type { WebSocketAdapter } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/app.setup';
import { ConsentsRepository } from '../../src/accounts/consents/consents.repository';
import { Clock } from '../../src/core/common/clock';
import { Env, loadEnv } from '../../src/core/config/env';
import { TokenVerifier } from '../../src/core/auth/token-verifier';
import { JobHandlerRegistry } from '../../src/core/jobs/job-handler-registry';
import { JobScheduler } from '../../src/core/jobs/job-scheduler';
import { PushPort } from '../../src/core/integrations/push/push.port';
import { SmsPort } from '../../src/core/integrations/sms/sms.port';
import { StoragePort } from '../../src/core/integrations/storage/storage.port';
import { PresenceService } from '../../src/core/realtime/presence.service';
import { WindowCounterStore } from '../../src/core/redis/window-counter-store';
import { RealtimePublisher } from '../../src/core/realtime/realtime-publisher';
import { FakeAllConsentedRepository } from '../support/fake-consents.repository';
import { FakeClock } from '../support/fake-clock';
import { FakeJobScheduler } from '../support/fake-job-scheduler';
import { FakePresence } from '../support/fake-presence';
import { FakePushPort } from '../support/fake-push.port';
import { FakeSmsPort } from '../support/fake-sms.port';
import { FakeRealtimePublisher } from '../support/fake-realtime-publisher';
import { FakeStoragePort } from '../support/fake-storage.port';
import { FakeWindowCounterStore } from '../support/fake-window-counter-store';
import { FakeTokenVerifier } from '../support/fake-token-verifier';

// 모든 e2e 테스트가 main.ts와 같은 setupApp을 거치도록 한 곳에서 앱을 만든다.
// 토큰 검증은 네트워크가 필요 없는 가짜로, 시계는 손으로 움직이는 FakeClock으로 바꿔 끼운다.
// 테스트에서 시계는 app.get<FakeClock>(Clock)으로, Storage는 app.get<FakeStoragePort>(StoragePort)로 꺼내 쓴다.
// Storage는 원격 Supabase에 닿지 않도록 항상 가짜로 바꾼다. 푸시는 app.get<FakePushPort>(PushPort).sent로 확인한다.
// 작업 큐는 Redis 없이 FakeJobScheduler로 바꾼다: app.get<FakeJobScheduler>(JobScheduler).runDue(시각).
// 결제·송금·조회수·인스타그램·운영자 알림은 NODE_ENV=test에서 가짜 구현이 그대로 쓰이므로 app.get(PaymentPort) 등으로 꺼내 확인한다.
// 실시간 전달과 연결 여부는 기본이 실제 소켓 구현이다(연결된 소켓이 없으면 아무 데도 가지 않는다). options.fakeRealtime이면 가짜로 바꿔
// app.get<FakeRealtimePublisher>(RealtimePublisher).sent와 app.get<FakePresence>(PresenceService).online으로 확인한다.
// options.enforceConsent가 아니면 모든 사용자가 현재 약관에 동의한 것으로 본다(FakeAllConsentedRepository).
// options.webSocketAdapter는 서버 여러 대 시험에서 Redis 어댑터를 끼운다(init 전에 붙여야 한다).
// options.env는 setupApp에 넘기는 값만 바꾼다(Swagger 등록, trust proxy). 요청 수 제한 값은 모듈이 process.env에서 읽으므로
// 바꾸려면 createTestApp을 부르기 전에 process.env.RATE_LIMIT_*를 설정한다(기본은 setup-env.ts의 아주 큰 값).
export async function createTestApp(
  extraControllers: Type<unknown>[] = [],
  options: {
    env?: Partial<Env>;
    fakeRealtime?: boolean;
    // true면 진짜 동의 저장소를 써서 ConsentGuard가 실제로 동의 기록을 요구한다(consents.e2e-spec이 쓴다).
    // 기본은 모든 사용자가 동의한 것으로 답하는 가짜라서, 동의와 상관없는 시험은 CONSENT_REQUIRED에 막히지 않는다.
    enforceConsent?: boolean;
    webSocketAdapter?: (
      app: INestApplication,
    ) => WebSocketAdapter | Promise<WebSocketAdapter>;
  } = {},
): Promise<INestApplication> {
  // 가짜 Storage도 같은 시계를 본다: 이어 올리기 토큰과 서명 읽기 주소의 만료 시각이 FakeClock을 따른다.
  const clock = new FakeClock();
  const builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: extraControllers,
  })
    .overrideProvider(TokenVerifier)
    .useClass(FakeTokenVerifier)
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(StoragePort)
    .useValue(new FakeStoragePort(clock))
    .overrideProvider(PushPort)
    .useValue(new FakePushPort())
    // 인증번호 문자도 기록만 한다: app.get<FakeSmsPort>(SmsPort).sent로 확인한다.
    .overrideProvider(SmsPort)
    .useValue(new FakeSmsPort())
    // 업로드 발급 한도의 Redis 저장소도 메모리 가짜로 바꾼다(시각은 위 FakeClock을 따른다): app.get<FakeWindowCounterStore>(WindowCounterStore).
    .overrideProvider(WindowCounterStore)
    .useValue(new FakeWindowCounterStore())
    .overrideProvider(JobScheduler)
    .useFactory({
      factory: (registry: JobHandlerRegistry) => new FakeJobScheduler(registry),
      inject: [JobHandlerRegistry],
    });
  if (!options.enforceConsent) {
    builder
      .overrideProvider(ConsentsRepository)
      .useValue(new FakeAllConsentedRepository());
  }
  if (options.fakeRealtime) {
    builder
      .overrideProvider(RealtimePublisher)
      .useValue(new FakeRealtimePublisher())
      .overrideProvider(PresenceService)
      .useValue(new FakePresence());
  }
  const moduleRef = await builder.compile();
  // main.ts와 같게 원본 본문을 보관한다(결제 웹훅 서명 검증).
  const app = moduleRef.createNestApplication({ rawBody: true });
  if (options.webSocketAdapter) {
    app.useWebSocketAdapter(await options.webSocketAdapter(app));
  }
  // 예상된 오류 로그가 테스트 출력을 어지럽히지 않게 한다.
  app.useLogger(false);
  setupApp(app, { env: { ...loadEnv(process.env), ...options.env } });
  await app.init();
  return app;
}

// getHttpServer()가 any를 돌려줘서 lint가 막히므로 타입을 좁혀 쓴다.
export function httpOf(app: INestApplication): Server {
  return app.getHttpServer() as Server;
}

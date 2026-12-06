import { config as loadDotenv } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp } from './app.setup';
import {
  createErrorReporter,
  errorReporterStartupWarnings,
  type ErrorReporter,
} from './core/common/observability/error-reporter';
import { exitOnStartupFailure } from './core/common/observability/startup-failure';
import { loadEnv } from './core/config/env';
import { assertNoFakesInProduction } from './core/integrations/assert-no-fakes';
import { assertWorkerOnInProduction } from './core/jobs/assert-worker';
import { deliveryStartupWarnings } from './money/settlements/delivery-startup';
import { RedisIoAdapter } from './core/realtime/redis-io.adapter';

const SHUTDOWN_TIMEOUT_MS = 10_000;

// 시작 실패 때 보고하려면 보고기가 필요한데 bootstrap 안에서 만들어서 밖으로 꺼내 둔다.
let startupReporter: ErrorReporter | undefined;

async function bootstrap() {
  // Nest가 .env를 읽기 전에 검사해야 하므로 여기서 먼저 올린다. 셸에 이미 있는 값은 덮어쓰지 않는다.
  loadDotenv({ quiet: true });
  // 운영에서 가짜 연동이 켜진 채로는 앱이 뜨지 않게 listen 전에 막는다. 스테이징이 허용 목록 덕에 가짜로 뜨면 키 이름만 한 줄 남긴다(값·비밀 없이).
  const env = loadEnv(process.env);
  const allowedFakes = assertNoFakesInProduction(env);
  if (allowedFakes.length > 0) {
    console.warn(
      `스테이징에서 가짜 연동을 허용해 시작해요: ${allowedFakes.join(', ')}`,
    );
  }
  // 작업자를 끈 운영 서버는 정산·지급·환급이 멈추므로 시작하지 않는다.
  assertWorkerOnInProduction(env);
  // 납품 확인이 꺼진 채 시작하면 확인 없이 진행되는 옛 동작이라 시작 때 한 줄 남긴다(막지는 않는다: 문제가 생겼을 때 되돌리는 길이다).
  for (const warning of deliveryStartupWarnings(env)) console.warn(warning);
  // 운영(DEPLOY_ENV=production)은 DSN이 없으면 loadEnv가 이미 거부했다. 여기는 DSN 없이 뜨는 스테이징에 시작 때 한 줄 남기는 경고다. DSN 값은 싣지 않는다.
  for (const warning of errorReporterStartupWarnings(env))
    console.warn(warning);
  // 오류 추적 SDK는 앱을 만들기 전에 시작한다. 시작 중에 나는 오류와 처리되지 않은 예외도 잡히게 하려는 것이다.
  const errorReporter = createErrorReporter(env);
  startupReporter = errorReporter;
  // 결제 통지의 서명은 받은 본문 그대로에 대한 것이라 원본 본문(rawBody)을 함께 보관한다.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  setupApp(app, { env, errorReporter });
  // 실시간 이벤트가 서버 여러 대에 퍼지도록 Redis 어댑터를 붙인다. 게이트웨이가 만들어지기 전(listen 전)에 해야 한다.
  const socketAdapter = new RedisIoAdapter(app, env.REDIS_URL);
  await socketAdapter.connectToRedis();
  app.useWebSocketAdapter(socketAdapter);
  // 종료 신호를 받으면 새 요청을 멈추고 DB 연결과 작업 큐 작업자를 닫은 뒤 종료 코드 0으로 끝낸다. 배포 때 처리 중인 작업이 끊기지 않게 한다.
  // enableShutdownHooks()는 닫은 뒤 같은 신호를 자기 자신에게 다시 보내 종료 코드가 143이 되므로(배포 도구가 실패로 읽는다) 직접 처리한다.
  // 신호가 연달아 와도(SIGINT 뒤 SIGTERM 등) 닫기는 한 번만 한다.
  let closing = false;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (closing) return;
      closing = true;
      // 닫는 데 걸리는 시간에 상한을 둔다. 넘으면 실패로 끝내 호스팅이 강제로 죽이기 전에 원인을 남긴다.
      setTimeout(() => {
        console.error(
          `종료가 ${SHUTDOWN_TIMEOUT_MS / 1000}초 안에 끝나지 않았어요.`,
        );
        process.exit(1);
      }, SHUTDOWN_TIMEOUT_MS).unref();
      // 닫은 뒤 아직 못 보낸 오류 보고를 내보낸다(flush는 던지지 않고 시간 제한이 있다).
      app
        .close()
        .then(() => errorReporter.flush?.(2000))
        .then(
          () => process.exit(0),
          (error: unknown) => {
            console.error('종료 중 오류가 났어요.', error);
            process.exit(1);
          },
        );
    });
  }
  await app.listen(process.env.PORT ?? 3000);
}
// 시작 실패는 원인을 남기고 종료 코드 1로 끝낸다. 오류 추적 SDK가 켜진 서버에서는 처리되지 않은 거부가 자동으로 종료되지
// 않을 수 있어(포트도 없이 살아 남음) 여기서 직접 끝낸다.
bootstrap().catch((error: unknown) =>
  exitOnStartupFailure(error, startupReporter),
);

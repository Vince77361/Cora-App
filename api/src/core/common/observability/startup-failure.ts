import type { ErrorReporter } from './error-reporter';

// 서버를 시작하다 실패했을 때(Redis 연결, 포트 사용 중 등) 쓰는 마지막 처리. 원인을 남기고, 보고하고, 반드시 종료 코드 1로 끝낸다.
// Sentry는 DSN이 있으면 처리되지 않은 Promise 거부의 기본 처리를 바꾸므로(Node의 "종료"가 꺼질 수 있다),
// 시작 실패가 "포트도 없이 살아 있는 프로세스"로 남지 않게 main.ts가 직접 끝낸다. 호스팅은 종료 코드로 다시 띄운다.
export async function exitOnStartupFailure(
  error: unknown,
  reporter: ErrorReporter | undefined,
  deps: {
    log: (...args: unknown[]) => void;
    exit: (code: number) => void;
  } = { log: console.error, exit: (code) => process.exit(code) },
): Promise<void> {
  deps.log('서버를 시작하지 못했어요.', error);
  try {
    reporter?.report(error, { status: 500 });
    await reporter?.flush?.(2000);
  } catch {
    // 보고가 실패해도 종료는 막지 않는다.
  }
  deps.exit(1);
}

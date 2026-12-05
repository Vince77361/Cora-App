import { ExternalServiceError, isTimeoutError } from './external-service-error';

export type HttpFetchInit = RequestInit & { timeoutMs?: number };

// 밖으로 나가는 HTTP는 모두 이 모양으로 한다. 어댑터가 주입받으면 테스트는 FakeHttpFetch를 넣어 실제 서비스로 나가지 않는다.
export type HttpFetch = (
  url: string,
  init?: HttpFetchInit,
) => Promise<Response>;

export const HTTP_FETCH = Symbol('HTTP_FETCH');

// 결제 승인·취소·지급은 호출하는 쪽이 timeoutMs: 30_000으로 넓힌다.
export const DEFAULT_HTTP_TIMEOUT_MS = 10_000;

// 호출한 쪽의 signal이 있으면 시간 제한과 함께 쓴다. 어느 쪽이든 먼저 끊으면 끝난다.
export function signalWithTimeout(init?: HttpFetchInit): AbortSignal {
  const timeout = AbortSignal.timeout(
    init?.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS,
  );
  return init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
}

export const defaultHttpFetch: HttpFetch = (url, init) => {
  // timeoutMs는 fetch의 옵션이 아니라서 넘기지 않는다.
  const rest: HttpFetchInit = { ...init };
  delete rest.timeoutMs;
  return fetch(url, { ...rest, signal: signalWithTimeout(init) });
};

// HttpFetch는 어느 서비스를 부르는지 모른다(주입 토큰 하나를 모든 어댑터가 나눠 쓴다).
// 어댑터가 자기 서비스 이름으로 한 번 감싸 쓰면, 시간 초과는 TIMEOUT, 그 밖의 네트워크 실패는 UNAVAILABLE로 바뀐다.
// 호출한 쪽이 직접 signal로 끊은 것은 시간 초과도 장애도 아니므로 그대로 던진다.
export function forService(service: string, http: HttpFetch): HttpFetch {
  return async (url, init) => {
    try {
      return await http(url, init);
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      throw new ExternalServiceError(
        service,
        isTimeoutError(error) ? 'TIMEOUT' : 'UNAVAILABLE',
      );
    }
  };
}

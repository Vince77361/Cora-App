import { ExternalServiceError, isTimeoutError } from './external-service-error';

// 응답을 검사해 JSON으로 읽는다. 오류 메시지에는 응답 본문을 싣지 않는다(카드·전화번호·토큰이 들어 있을 수 있다).
// - 4xx: 우리가 보낸 요청을 서비스가 거절했다 → REJECTED (다시 보내도 같다)
// - 5xx: 서비스 쪽 장애 → UNAVAILABLE (나중에 다시 해 볼 수 있다)
// - 그 밖의 2xx 아닌 상태(리다이렉트 등), JSON이 아닌 본문, guard를 통과하지 못한 모양 → INVALID_RESPONSE
export async function readJson<T>(
  service: string,
  res: Response,
  guard: (value: unknown) => value is T,
): Promise<T> {
  if (!res.ok) {
    // 읽지 않은 본문이 연결을 붙잡지 않게 닫는다.
    await res.body?.cancel().catch(() => undefined);
    if (res.status >= 400 && res.status < 500) {
      throw new ExternalServiceError(service, 'REJECTED', res.status);
    }
    if (res.status >= 500) {
      throw new ExternalServiceError(service, 'UNAVAILABLE', res.status);
    }
    throw new ExternalServiceError(service, 'INVALID_RESPONSE', res.status);
  }
  let value: unknown;
  try {
    value = await res.json();
  } catch (error) {
    throw new ExternalServiceError(
      service,
      isTimeoutError(error) ? 'TIMEOUT' : 'INVALID_RESPONSE',
      isTimeoutError(error) ? undefined : res.status,
    );
  }
  if (!guard(value)) {
    throw new ExternalServiceError(service, 'INVALID_RESPONSE', res.status);
  }
  return value;
}

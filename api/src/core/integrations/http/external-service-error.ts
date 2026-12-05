export type ExternalServiceErrorKind =
  'TIMEOUT' | 'UNAVAILABLE' | 'REJECTED' | 'INVALID_RESPONSE';

// 외부 서비스 호출이 실패했을 때 어댑터가 던지는 오류.
// 메시지는 `<service> <kind> <status>`뿐이다. 응답 본문·요청 주소(쿼리)·전화번호·토큰은 로그와 오류 응답으로 새기 쉬워서 싣지 않는다.
// 원인(cause)도 붙이지 않는다: fetch 오류의 cause에 주소와 쿼리가 들어 있다.
export class ExternalServiceError extends Error {
  constructor(
    readonly service: string,
    readonly kind: ExternalServiceErrorKind,
    readonly status?: number,
  ) {
    super(
      status === undefined
        ? `${service} ${kind}`
        : `${service} ${kind} ${status}`,
    );
    this.name = 'ExternalServiceError';
  }
}

// AbortSignal.timeout이 끊으면 fetch와 본문 읽기가 이 이름의 DOMException으로 거절된다.
// DOMException은 실행 환경(jest 샌드박스 등)에 따라 Error의 인스턴스가 아니라서 이름만 본다.
export function isTimeoutError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'TimeoutError'
  );
}

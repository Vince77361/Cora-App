import { ExternalServiceError } from '../http/external-service-error';
import {
  SnsPersonalAccountError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../platform-metrics';

const SERVICE = 'instagram';

// 플랫폼 한도(4 앱, 17 사용자, 613 사용자 지정)와 Instagram 호출 한도(80002).
const RATE_LIMIT_CODES: readonly number[] = [4, 17, 613, 80002];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// 그래프 API 오류 본문 `{error:{code,message,...}}`만 읽는다.
// code 교환 엔드포인트의 `{error_type, code, error_message}`는 일부러 보지 않는다: 이 모양은 항상
// "코드가 거절됐다"는 뜻이라 호출한 쪽이 연결을 처음부터 다시 시작하게 하면 된다.
function readGraphError(
  body: unknown,
): { code: number; message: string } | null {
  if (!isRecord(body) || !isRecord(body.error)) return null;
  const { code, message } = body.error;
  if (typeof code !== 'number') return null;
  return { code, message: typeof message === 'string' ? message : '' };
}

// 호출 한도에 걸렸을 때 다시 시도할 때까지 기다릴 초. 헤더가 없거나 읽을 수 없으면 null이다.
// 헤더는 `{ "<비즈니스 ID>": [ { estimated_time_to_regain_access: <분> } ] }` 모양이고,
// 여러 항목이면 가장 오래 걸리는 쪽에 맞춘다(일찍 다시 부르면 또 걸린다).
function retryAfterSeconds(headers: Headers): number | null {
  const raw = headers.get('x-business-use-case-usage');
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  let maxMinutes = 0;
  for (const entries of Object.values(parsed)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries as unknown[]) {
      if (!isRecord(entry)) continue;
      const minutes = entry.estimated_time_to_regain_access;
      if (typeof minutes === 'number' && Number.isFinite(minutes)) {
        maxMinutes = Math.max(maxMinutes, minutes);
      }
    }
  }
  return maxMinutes > 0 ? Math.round(maxMinutes * 60) : null;
}

// 인스타그램이 돌려준 오류를 포트 오류로 바꾼다.
// 던지는 오류의 메시지에는 응답 본문·요청 주소·토큰·code를 싣지 않는다(본문은 종류를 가르는 데만 읽는다).
export function toPortError(
  body: unknown,
  status: number,
  headers: Headers,
): Error {
  const graph = readGraphError(body);
  if (graph !== null) {
    if (graph.code === 190) return new SnsTokenExpiredError();
    if (RATE_LIMIT_CODES.includes(graph.code)) {
      return new SnsRateLimitedError(retryAfterSeconds(headers));
    }
    if (graph.code === 10 && /not business or creator/i.test(graph.message)) {
      return new SnsPersonalAccountError();
    }
  }
  // readJson과 같은 기준이다: 4xx는 거절, 5xx는 서비스 장애, 그 밖은 이상한 응답.
  if (status >= 400 && status < 500) {
    return new ExternalServiceError(SERVICE, 'REJECTED', status);
  }
  if (status >= 500) {
    return new ExternalServiceError(SERVICE, 'UNAVAILABLE', status);
  }
  return new ExternalServiceError(SERVICE, 'INVALID_RESPONSE', status);
}

import { createHmac, timingSafeEqual } from 'node:crypto';

// 허용 시각 오차(초). 규격(Standard Webhooks)은 "허용 오차 안"이라고만 하고 수치를 정하지 않아서 우리가 5분으로 정했다.
// 서버 시계가 어긋난 쪽(미래)도 같은 폭으로 받는다.
export const HOOK_TOLERANCE_SECONDS = 5 * 60;

const SECRET_PREFIX = 'v1,whsec_';
const SIGNATURE_PREFIX = 'v1,';
// HMAC-SHA256 출력은 32바이트다. 길이가 다른 값은 비교하기 전에 걸러서 timingSafeEqual이 던지지 않게 한다.
const DIGEST_BYTES = 32;

// Supabase가 알려 주는 `v1,whsec_<base64>`에서 HMAC 키(base64를 푼 바이트)를 꺼낸다.
// 비었거나 형식이 다르면 null: 비밀값이 없는 서버가 "서명 없음 = 통과"가 되지 않게 부르는 쪽이 거절해야 한다.
export function parseHookSecret(secret: string | undefined): Buffer | null {
  const trimmed = secret?.trim();
  if (!trimmed || !trimmed.startsWith(SECRET_PREFIX)) return null;
  const encoded = trimmed.slice(SECRET_PREFIX.length);
  if (encoded === '') return null;
  const key = Buffer.from(encoded, 'base64');
  return key.length === 0 ? null : key;
}

// 서명할 내용은 `${id}.${timestamp}.${원문 본문}`이다. 본문은 파싱한 JSON이 아니라 받은 바이트 그대로여야 한다.
// 시험이 올바른 서명을 만들 때도 쓴다.
export function computeHookSignature(
  secret: string,
  id: string,
  timestamp: string,
  rawBody: string,
): string | null {
  const key = parseHookSecret(secret);
  if (!key) return null;
  const digest = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest('base64');
  return `${SIGNATURE_PREFIX}${digest}`;
}

export interface VerifyHookInput {
  secret: string | undefined;
  id?: string;
  timestamp?: string;
  signature?: string;
  rawBody: string;
  nowSeconds: number;
}

// 서명과 시각을 확인한다. 하나라도 틀리거나 없으면 false.
// 서명 헤더는 `v1,<base64>` 항목의 목록이고(키를 바꾸는 중에는 둘 이상), 하나라도 맞으면 통과한다.
// 목록 구분자: 규격 문서는 공백, Supabase 서버 소스는 ", "라서 공백과 쉼표 뒤 공백을 모두 구분자로 본다.
// webhook-id로 중복을 걸러내지 않는다: 규격은 권하지만 Supabase 서버 소스는 재시도마다 id를 새로 만들어서
// 재시도를 막을 수 없고, 같은 사용자의 재요청은 Supabase가 번호별 60초 간격(over_sms_send_rate_limit)으로 막는다.
export function verifyHookSignature(input: VerifyHookInput): boolean {
  const { id, timestamp, signature } = input;
  if (!id || !timestamp || !signature) return false;
  const key = parseHookSecret(input.secret);
  if (!key) return false;
  // 정수 초만 받는다. Number('')나 Number('1e9') 같은 느슨한 변환이 시각 검사를 비켜 가지 못하게 한다.
  if (!/^\d{1,15}$/.test(timestamp)) return false;
  if (Math.abs(input.nowSeconds - Number(timestamp)) > HOOK_TOLERANCE_SECONDS) {
    return false;
  }
  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${input.rawBody}`)
    .digest();
  // 항목을 하나라도 건너뛰지 않고 모두 비교한다(맞는 항목의 위치로 시간 차이가 나지 않게).
  let matched = false;
  for (const part of signature.split(/\s+/)) {
    // ", "로 이은 목록이면 항목 끝에 쉼표가 남는다. base64에는 쉼표가 없으니 떼어도 값은 그대로다.
    const entry = part.replace(/,+$/, '');
    if (!entry.startsWith(SIGNATURE_PREFIX)) continue;
    const given = Buffer.from(entry.slice(SIGNATURE_PREFIX.length), 'base64');
    if (given.length !== DIGEST_BYTES) continue;
    if (timingSafeEqual(given, expected)) matched = true;
  }
  return matched;
}

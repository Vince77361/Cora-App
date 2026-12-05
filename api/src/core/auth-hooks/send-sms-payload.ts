// Supabase Send SMS Hook가 보내는 본문에서 우리가 쓰는 두 값만 꺼낸다.
// 본문의 나머지(user.id, email, identities 등)는 읽지도 보관하지도 않는다.
export interface SendSmsPayload {
  // +821000000001 모양(국제 형식, + 포함).
  phoneE164: string;
  otp: string;
}

// 한국 휴대폰(010)만 보낸다. 앱이 010 번호만 받고, 그 밖의 번호는 해외 문자 요금을 노리는 호출(SMS pumping)일 수 있다.
// Supabase에 공개 키만 있으면 누구나 아무 번호로 인증번호를 요청할 수 있어서, 마지막 문은 이 서버가 닫는다.
// 번호 형식 [확인 필요]: 문서는 `user.phone`을 E.164로 적었지만 Supabase는 번호를 + 없이 저장한다. 둘 다 받고 +를 붙여 맞춘다.
const KOREAN_MOBILE = /^\+?(8210\d{8})$/;
// 문서가 정한 형식: `sms.otp`는 6자리 숫자 문자열.
const OTP = /^\d{6}$/;

export type SendSmsParseResult =
  | { ok: true; payload: SendSmsPayload }
  | { ok: false; reason: 'BAD_JSON' | 'BAD_SHAPE' | 'PHONE_NOT_ALLOWED' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// 실패 이유는 분류 코드만 돌려준다(번호·인증번호를 오류나 로그에 실어 나르지 않기 위해).
export function parseSendSmsPayload(rawBody: string): SendSmsParseResult {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return { ok: false, reason: 'BAD_JSON' };
  }
  if (!isRecord(json) || !isRecord(json.user) || !isRecord(json.sms)) {
    return { ok: false, reason: 'BAD_SHAPE' };
  }
  const { phone } = json.user;
  const { otp } = json.sms;
  if (typeof phone !== 'string' || typeof otp !== 'string' || !OTP.test(otp)) {
    return { ok: false, reason: 'BAD_SHAPE' };
  }
  const match = KOREAN_MOBILE.exec(phone);
  if (!match) return { ok: false, reason: 'PHONE_NOT_ALLOWED' };
  return { ok: true, payload: { phoneE164: `+${match[1]}`, otp } };
}

// 문자 본문. 2026-11-11 소유자 결정 19의 제안 문구이고 소유자 확인 전이다 [제안].
// 국내 업체는 광고성이 아닌 인증 문자라도 업체가 문구 형식을 요구할 수 있다(업체를 정한 뒤 확인).
export function verificationText(otp: string): string {
  return `[Cora] 인증번호 ${otp}`;
}

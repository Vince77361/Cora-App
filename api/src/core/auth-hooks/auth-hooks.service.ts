import { Injectable } from '@nestjs/common';
import { SmsPort } from '../integrations/sms/sms.port';
import { SendSmsPayload, verificationText } from './send-sms-payload';

@Injectable()
export class AuthHooksService {
  constructor(private readonly sms: SmsPort) {}

  // Supabase 훅의 전체 예산은 5초(재시도 포함)다. 실제 문자 업체 어댑터는 HttpFetch의 시간 제한을
  // 5초보다 한참 짧게(제안 4_000ms) 줘서, 시간이 다 되기 전에 우리가 먼저 실패로 답하게 한다.
  // 업체 오류는 ExternalServiceError로 올라오고, 필터가 서버 오류(500)로 바꾼다 — Supabase는 그것을 사용자에게 500으로 돌려준다.
  async sendVerificationCode(payload: SendSmsPayload): Promise<void> {
    await this.sms.send({
      phoneE164: payload.phoneE164,
      text: verificationText(payload.otp),
    });
  }
}

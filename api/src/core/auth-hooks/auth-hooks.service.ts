import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import { securityLog } from '../common/logging/security-log';
import { SmsPort } from '../integrations/sms/sms.port';
import { verifyHookSignature } from './hook-signature';
import {
  parseSendSmsPayload,
  SendSmsPayload,
  verificationText,
} from './send-sms-payload';

const REJECTED_MESSAGE = '훅 요청의 서명이 올바르지 않아요.';

export interface SendSmsHookRequest {
  // 서명은 파싱된 JSON이 아니라 받은 본문 그대로에 대한 것이다.
  rawBody: string;
  id?: string;
  timestamp?: string;
  signature?: string;
}

@Injectable()
export class AuthHooksService {
  constructor(
    private readonly config: ConfigService,
    private readonly clock: Clock,
    private readonly sms: SmsPort,
  ) {}

  // 로그인 없이 열려 있는 주소이므로 서명을 통과한 요청만 처리한다.
  async handleSendSms(request: SendSmsHookRequest): Promise<void> {
    const verified = verifyHookSignature({
      secret: this.config.get<string>('SEND_SMS_HOOK_SECRET'),
      id: request.id,
      timestamp: request.timestamp,
      signature: request.signature,
      rawBody: request.rawBody,
      nowSeconds: Math.floor(this.clock.now().getTime() / 1000),
    });
    if (!verified) {
      // 사유(비밀값 없음, 서명 불일치, 시각 초과)를 호출자에게 알려 주지 않는다. 번호·인증번호는 본문에만 있고 로그에 넣지 않는다.
      securityLog('WEBHOOK_REJECTED', {
        target: 'POST /auth-hooks/send-sms',
        result: 'DENIED',
        reason: 'SIGNATURE',
      });
      throw new AppError('WEBHOOK_REJECTED', REJECTED_MESSAGE);
    }

    // 서명이 맞은 요청의 본문이 기대와 다르면 400이다. Supabase는 훅의 400을 사용자에게 500으로 바꿔 돌려주므로
    // 앱에는 "잠시 후 다시 시도해 주세요."로 보인다(잘못된 번호를 앱이 이미 걸러서 정상 흐름에서는 나지 않는다).
    const parsed = parseSendSmsPayload(request.rawBody);
    if (!parsed.ok) {
      securityLog('WEBHOOK_REJECTED', {
        target: 'POST /auth-hooks/send-sms',
        result: 'DENIED',
        reason: parsed.reason,
      });
      throw new AppError('VALIDATION_FAILED', '훅 요청 값이 올바르지 않아요.');
    }

    await this.sendVerificationCode(parsed.payload);
  }

  // Supabase 훅의 전체 예산은 5초(재시도 포함)다. 실제 문자 업체 어댑터는 HttpFetch의 시간 제한을
  // 5초보다 한참 짧게(제안 4_000ms) 줘서, 시간이 다 되기 전에 우리가 먼저 실패로 답하게 한다.
  // 업체 오류는 ExternalServiceError로 올라오고, 필터가 서버 오류(500)로 바꾼다 — Supabase는 그것을 사용자에게 500으로 돌려준다.
  private async sendVerificationCode(payload: SendSmsPayload): Promise<void> {
    await this.sms.send({
      phoneE164: payload.phoneE164,
      text: verificationText(payload.otp),
    });
  }
}

import { Logger } from '@nestjs/common';
import { SmsPort } from './sms.port';

// 개발·테스트용. 실제로 문자를 보내지 않는다.
// 번호와 본문(인증번호)은 로그에 남기지 않는다: "보냈다"는 사실만 남긴다.
// 개발에서 로그인하려면 Supabase의 테스트 번호와 고정 인증번호를 쓰거나 앱의 가짜 로그인 어댑터를 쓴다.
export class FakeSmsAdapter extends SmsPort {
  private readonly logger = new Logger(FakeSmsAdapter.name);

  // 받은 번호와 본문은 쓰지 않는다(그래서 매개변수도 받지 않는다).
  send(): Promise<void> {
    this.logger.log('문자(가짜) 발송');
    return Promise.resolve();
  }
}

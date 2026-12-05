import { SmsPort } from '../../src/core/integrations/sms/sms.port';

type SmsInput = Parameters<SmsPort['send']>[0];

// 네트워크 없이 문자 발송을 흉내 낸다. 보낸 번호와 본문을 기록해 테스트가 확인한다.
export class FakeSmsPort extends SmsPort {
  readonly sent: SmsInput[] = [];
  // 문자 업체가 죽은 상황을 만든다.
  fail = false;

  send(input: SmsInput): Promise<void> {
    if (this.fail) return Promise.reject(new Error('sms down'));
    this.sent.push(input);
    return Promise.resolve();
  }
}

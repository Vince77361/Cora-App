// 문자(SMS) 발송 포트. 구현체는 IntegrationsModule이 SMS_ADAPTER 값으로 고른다.
// 부르는 곳은 Supabase의 Send SMS Hook을 받는 AuthHooksController 하나다.
// 인증번호 문자는 Supabase Auth가 번호와 인증번호를 정해 훅으로 넘기므로, 이 포트는 "받은 글을 보내기"만 한다.
export abstract class SmsPort {
  // phoneE164는 +821000000001 같은 국제 형식, text는 그대로 나갈 문자 본문(인증번호가 들어 있다).
  // 구현체는 번호와 본문을 로그·오류 메시지에 넣지 않는다.
  abstract send(input: { phoneE164: string; text: string }): Promise<void>;
}

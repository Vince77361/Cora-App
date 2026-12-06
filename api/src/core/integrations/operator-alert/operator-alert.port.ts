// 운영자에게 사람이 봐야 할 일을 알리는 포트. 구현체는 OPERATOR_ALERT_ADAPTER 값으로 고른다.
// 제목과 본문은 어느 구현이든 sanitizeAlertBody를 거쳐 나간다(전화번호·토큰은 가려진다).
// idempotencyKey는 같은 알림을 다시 보내도 서비스가 한 번만 처리하게 하는 키다(작업 큐의 재시도용). 호출하는 쪽은 주지 않는다.
export abstract class OperatorAlertPort {
  abstract alert(input: {
    subject: string;
    body: string;
    idempotencyKey?: string;
  }): Promise<void>;
}

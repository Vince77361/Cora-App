// 운영자 알림을 "실제로 내보내는" 구현(가짜 또는 메일)을 가리키는 주입 토큰.
// OperatorAlertPort는 호출하는 쪽이 쓰는 입구라서 real일 때는 작업 큐에 올리기만 하고, 작업 처리기가 이 토큰의 구현을 불러 실제로 보낸다.
export const OPERATOR_ALERT_SENDER = Symbol('OPERATOR_ALERT_SENDER');

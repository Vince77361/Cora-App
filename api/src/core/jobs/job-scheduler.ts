import type { JobName } from './job-names';

// 작업은 협업에 붙거나(결제 이후의 작업), 오퍼에 붙거나(오퍼가 협업을 만들기 전·없이 도는 작업: 거절 알림, 결제 기한 만료),
// 결제에 붙는다(결제 대기 재확인).
// draftId는 옛 초안 반응 알림 작업(draft-brand-reminder)만 실었다. 처리기는 없고, 휴면 production의 draft-job-payload가 읽는 모양이라 남긴다.
// daysLeft는 제출 기한 알림 작업만 싣는다: 기한까지 남은 날(3 또는 1).
// dayIndex는 조회수 스냅샷 작업만 싣는다: 제출한 날부터 지난 날(0~14, 측정 기간만큼).
export type CollaborationJobPayload = {
  collaborationId: string;
  draftId?: string;
  daysLeft?: number;
  dayIndex?: number;
};
// attempt는 결제 대기 재확인의 몇 번째 시도인지(1부터)다.
export type PaymentJobPayload = { paymentId: string; attempt: number };
// declinedAt(ISO 시각)은 거절 알림 작업만 싣는다: 어느 거절에 대한 작업인지 처리기가 알아야 옛 작업을 건너뛴다.
// version은 판본 응답 기한 작업만 싣는다: 최신 판본이 아닌 작업은 처리기가 건너뛴다.
export type OfferJobPayload = {
  offerId: string;
  declinedAt?: string;
  version?: number;
};
// 지급 송금 작업은 지급 행에 붙는다.
export type PayoutJobPayload = { payoutId: string };
// 사장님의 취소 요청 만료 작업은 요청 행에 붙는다.
export type CancelRequestJobPayload = { cancelRequestId: string };
// 회원 탈퇴 정리 작업은 사용자에 붙는다(jobKey는 account-deletion:<userId>).
export type AccountDeletionJobPayload = { userId: string };
// 운영자 알림 메일 작업. 제목·본문은 올리기 전에 sanitizeAlertBody를 거친 값이다(Redis에 개인정보가 남지 않게).
// alertId는 알림마다 하나로, 재시도가 같은 메일을 두 번 보내지 않게 하는 멱등 키로 쓰인다.
export type OperatorAlertJobPayload = {
  subject: string;
  body: string;
  alertId: string;
};
// 매일 도는 반복 작업은 가리킬 대상이 없다: 처리기가 때가 되면 스스로 할 일을 찾는다.
export type RepeatingJobPayload = Record<string, never>;
export type JobPayload =
  | RepeatingJobPayload
  | CollaborationJobPayload
  | OfferJobPayload
  | PaymentJobPayload
  | PayoutJobPayload
  | CancelRequestJobPayload
  | AccountDeletionJobPayload
  | OperatorAlertJobPayload;

// 큐가 실행 때 넘기는 정보. finalAttempt는 이 실행이 마지막 시도인지다(실패해도 더 이상 재시도하지 않는다).
// 재시도마다 운영자에게 알리지 않고 마지막 시도에서만 알리려는 처리기가 쓴다. 안 넘기면 마지막 시도로 본다.
// jobId는 로그의 요청 ID(job:<작업 이름>:<작업 ID>)를 만드는 데 쓴다.
export type JobRunContext = { finalAttempt: boolean; jobId?: string };

// 작업 처리기. 다시 실행돼도 같은 결과를 내야 하고, 시각은 Clock에서 읽는다.
export type JobHandler = (
  payload: JobPayload,
  context?: JobRunContext,
) => Promise<void>;

// 지연 작업 등록 포트. 실제 구현은 BullMQ, 테스트는 FakeJobScheduler.
export abstract class JobScheduler {
  // jobKey가 같으면 한 번만 등록된다(이미 등록돼 있으면 아무 일도 하지 않는다).
  abstract schedule(
    name: JobName,
    payload: JobPayload,
    runAt: Date,
    jobKey: string,
  ): Promise<void>;

  // 매일 한국 시간 hourKst시 정각(0~23)에 도는 반복 작업을 등록한다. 서버가 시작할 때마다 불러도 되도록
  // jobKey가 같으면 하나로 남는다(다시 불러도 아무것도 늘지 않는다).
  abstract repeatDaily(
    name: JobName,
    options: { hourKst: number; jobKey: string },
  ): Promise<void>;

  // 아직 실행되지 않은 작업을 지운다. 지운 뒤에는 같은 jobKey로 다시 등록할 수 있다.
  abstract cancel(jobKey: string): Promise<void>;
}

import { Logger } from '@nestjs/common';
import { currentRequestContext } from '../request-context/request-context';

// 뒤 Task가 쓰는 이름까지 미리 둔다(동의 기록, 탈퇴 요청, 결제 통지 거절 등).
export type SecurityEvent =
  | 'AUTH_FAILED'
  | 'AUTH_INFRA_FAILED'
  | 'ROLE_CHANGED'
  | 'FORBIDDEN'
  | 'PAYMENT_RESULT'
  | 'PAYOUT_RESULT'
  | 'REFUND_RESULT'
  | 'WEBHOOK_REJECTED'
  // 요청 수 제한(429). target은 `메서드 경로틀`, reason은 제한 이름(ip | user). 사용자 ID와 IP는 싣지 않는다(omitIp).
  | 'RATE_LIMITED'
  | 'CONSENT_RECORDED'
  | 'ACCOUNT_DELETION_REQUESTED'
  // 탈퇴 정리 작업의 결과. reason: DONE | BLOCKED | FAILED | RESUMED
  | 'ACCOUNT_DELETION_RESULT'
  | 'OPS_COMMAND'
  // 관리자 웹(설계 3.10). userId 칸에는 운영자 id만 넣고 아이디·암호·코드·설정 코드·토큰은 넣지 않는다.
  // ADMIN_LOGIN reason: BAD_CREDENTIALS | LOCKED | TOTP_REUSED
  | 'ADMIN_LOGIN'
  | 'ADMIN_LOGOUT'
  // ADMIN_DENIED reason: IP | ROLE | CSRF | SESSION | STEP_UP(돈 명령의 확인 코드가 없거나 틀리거나 이미 쓴 것)
  //   | MEDIATE(신고·멈춤·이의가 없는 대화방을 관리자 웹에서 열려고 함)
  | 'ADMIN_DENIED'
  // 처음 설정(설정 코드 → TOTP → 암호). reason: START | FINISH | BAD_SETUP
  | 'ADMIN_SETUP';

export interface SecurityLogFields {
  userId?: string;
  // 대상 ID(협업 ID 등). 요청 경로를 쓸 때도 쿼리 문자열은 넣지 않는다.
  target?: string;
  // 같은 건을 가리키는 ID(지급 ID, 환급 ID 등). 재시도로 같은 사건이 여러 번 남아도 같은 건인지 알아볼 수 있게 한다.
  ref?: string;
  // 돈이 오간 사건의 금액(원). 계좌·카드 정보는 어떤 필드에도 넣지 않는다.
  amount?: number;
  result: 'ALLOWED' | 'DENIED' | 'FAILED';
  // true면 요청 문맥의 IP를 싣지 않는다. 429처럼 한 줄이 공격자 수만큼 늘 수 있는 사건에서, 로그만으로 IP 목록이 쌓이지 않게 한다.
  omitIp?: boolean;
  // 분류 코드만 쓴다(EXPIRED, INVALID 같은 것). 토큰·전화번호·메시지 본문을 넣지 않는다.
  reason?: string;
}

const MAX_VALUE_LENGTH = 200;
const logger = new Logger('Security');

// 줄을 바꾸는 문자를 지워 한 사건이 항상 한 줄이 되게 한다(가짜 로그 줄을 끼워 넣는 공격 방지).
function clean(value: string | undefined): string | undefined {
  return value?.replace(/[\r\n]/g, '').slice(0, MAX_VALUE_LENGTH);
}

// 인증·권한·역할·돈 사건을 한 줄 JSON으로 남긴다. 요청 ID는 응답 헤더·오류 본문의 것과 같다.
// 출력은 앱의 Logger를 거치므로 테스트에서 끄는 방식과 로그 수준 설정이 그대로 적용된다.
export function securityLog(
  event: SecurityEvent,
  fields: SecurityLogFields,
): void {
  const context = currentRequestContext();
  const level =
    fields.result === 'FAILED'
      ? 'error'
      : fields.result === 'DENIED'
        ? 'warn'
        : 'info';
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    requestId: clean(context?.requestId),
    ip: fields.omitIp ? undefined : clean(context?.ip),
    userId: clean(fields.userId),
    target: clean(fields.target),
    ref: clean(fields.ref),
    amount: fields.amount,
    result: fields.result,
    reason: clean(fields.reason),
  });
  if (level === 'error') logger.error(line);
  else if (level === 'warn') logger.warn(line);
  else logger.log(line);
}

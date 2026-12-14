import { OperatorRole } from '@prisma/client';

// 관리자 웹에서 역할마다 실행할 수 있는 운영 명령(설계 3.7 표 그대로). 표에 없는 명령·역할은 모두 거절한다(deny-by-default).
// 웹이 버튼을 숨기는 것은 편의일 뿐이고, 서버가 명령마다 이 표로 다시 검사한다.
// post-note(Task 8)처럼 아직 COMMAND_SPECS에 없는 명령도 미리 올려 둔다. 올리지 않으면 명령이 생긴 날 모든 역할에 403이 되고,
// 명령이 없는 동안은 목록(GET /admin/api/commands)이 내려 주지 않으며 실행도 404다.
const VIEWER_COMMANDS = ['show'];

const OPERATOR_COMMANDS = [
  ...VIEWER_COMMANDS,
  'halt',
  'resume',
  'resolve-report',
  // 신고로 숨겨진 대표 게시물을 다루는 명령. resolve-report와 같은 역할이다(돈을 움직이지 않는다).
  'unhide-content',
  'delete-content',
  'resolve-content-reports',
  // (나) 묶음 Ruling 17. 돈을 움직이지 않는다.
  'clear-creator-text',
  // 쇼츠 제출 때 묶인 유튜브 채널을 푼다. 돈을 움직이지 않고 되돌릴 수 있어(다시 제출하면 묶인다) 같은 역할이다.
  'unbind-channel',
  // 사용자 이용 정지와 해제(공통 모델 19장). 돈을 움직이지 않고 되돌릴 수 있어 halt·resume과 같은 역할이다.
  'suspend-user',
  'suspend-reported-user',
  'unsuspend-user',
  'show-conversation',
  'post-note',
  // 같은 중복 방지 키로 다시 보내기만 한다(금액을 정하지 않는다).
  'retry-payout',
  'retry-refund',
];

// 돈의 결과를 정하는 명령(설계 3.8). ADMIN만 실행하고, 실행할 때마다 새 TOTP 코드(stepUpCode)를 요구한다.
// resolve-delivery는 reject일 때만 돈이 움직이지만, 값을 보고 가르면 규칙이 두 곳에 생기므로 confirm도 같은 확인을 지난다(R15).
const MONEY_COMMAND_NAMES = [
  'force-refund',
  'force-payout',
  'refund-payment',
  'resume-settlement',
  'confirm-evidence',
  'resolve-dispute',
  'resolve-delivery',
];

export const MONEY_COMMANDS: ReadonlySet<string> = new Set(MONEY_COMMAND_NAMES);

export const ROLE_COMMANDS: Record<OperatorRole, ReadonlySet<string>> = {
  VIEWER: new Set(VIEWER_COMMANDS),
  OPERATOR: new Set(OPERATOR_COMMANDS),
  ADMIN: new Set([...OPERATOR_COMMANDS, ...MONEY_COMMAND_NAMES]),
};

// 역할 값은 세션 가드가 DB에서 읽은 것만 온다. 그래도 표의 자기 칸만 보게 해 'constructor' 같은 값이 프로토타입을 타지 않게 한다.
export function canRun(role: OperatorRole, name: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(ROLE_COMMANDS, role)) return false;
  return ROLE_COMMANDS[role].has(name);
}

export function needsStepUp(name: string): boolean {
  return MONEY_COMMANDS.has(name);
}

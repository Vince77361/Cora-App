export type FlagKind = 'uuid' | 'int' | 'text';

export interface FlagSpec {
  name: string;
  kind: FlagKind;
  help: string;
  // true이면 빼도 된다(주면 형식을 검사한다).
  optional?: boolean;
  // text 값이 이 중 하나여야 한다(글자 그대로, 대소문자 구분).
  choices?: string[];
}

export interface CommandSpec {
  name: string;
  summary: string;
  // 읽기 전용 명령(show)만 --operator·--reason을 받지 않는다.
  readOnly?: boolean;
  // 서버의 명령줄(yarn ops)에서만 실행한다. 관리자 웹은 목록에 보이지 않고 실행도 거절한다(운영자 계정 명령).
  cliOnly?: boolean;
  flags: FlagSpec[];
}

// 모든 돈 정정은 이 명령으로만 한다(DB를 직접 고치지 않는다). 읽기 전용이 아닌 명령은 --operator와 --reason이 필수이고
// ops_audit_logs에 한 줄을 남긴다.
export const COMMAND_SPECS: CommandSpec[] = [
  {
    name: 'halt',
    summary: '돈을 보관 중인 협업을 멈춘다(등록된 작업을 취소한다).',
    flags: [{ name: 'collaboration', kind: 'uuid', help: '협업 id' }],
  },
  {
    name: 'resume',
    summary:
      '멈춘 협업을 멈추기 전 단계로 되돌린다(신고로 멈춘 협업 포함). 집계 중이었다면 일찍 정산하지 않고 남은 날을 이어서 센다(기록되지 않은 날의 조회수 작업을 원래 시각으로 다시 올리고, 정산은 원래 정산 시각, 이미 지났으면 바로). 납품 확인을 기다리던 협업은 확인 기한을 지금 + 24시간 이상으로 늘리고 자동 확인을 다시 올린다(돈이 있으면 정산도 그 뒤로). 납품 이의로 멈춘 협업은 되돌리지 않는다(resolve-delivery로만 푼다). 조회수를 읽지 못해 멈춘 협업을 바로 정산하려면 resume-settlement, 금액을 직접 정하려면 force-payout을 쓴다.',
    flags: [{ name: 'collaboration', kind: 'uuid', help: '협업 id' }],
  },
  {
    name: 'resume-settlement',
    summary:
      '조회수를 읽지 못해 멈춘 협업을 주어진 조회수로 정산한다. 블로그 협업(세는 단위 클릭)은 --views가 조회수가 아니라 클릭 수다.',
    flags: [
      { name: 'collaboration', kind: 'uuid', help: '협업 id' },
      { name: 'views', kind: 'int', help: '확인한 조회수(블로그는 클릭 수)' },
    ],
  },
  {
    name: 'force-refund',
    summary: '보관 중인 전액과 수수료를 사장님에게 환급하고 REFUNDED로 끝낸다.',
    flags: [{ name: 'collaboration', kind: 'uuid', help: '협업 id' }],
  },
  {
    name: 'force-payout',
    summary:
      '보관액 안에서 amount를 지급하고 남은 금액을 환급한 뒤 SETTLED로 끝낸다.',
    flags: [
      { name: 'collaboration', kind: 'uuid', help: '협업 id' },
      { name: 'amount', kind: 'int', help: '지급액(원, 보관액 이하)' },
    ],
  },
  {
    name: 'retry-payout',
    summary:
      'FAILED·지급일이 지난 PENDING 지급을 같은 중복 방지 키로 다시 보낸다.',
    flags: [{ name: 'payout', kind: 'uuid', help: '지급 id' }],
  },
  {
    name: 'retry-refund',
    summary: 'PENDING·FAILED 환급을 같은 중복 방지 키로 다시 PG에 보낸다.',
    flags: [{ name: 'refund', kind: 'uuid', help: '환급 id' }],
  },
  {
    name: 'refund-payment',
    summary:
      '협업에 반영되지 못한 승인 결제(늦은 승인, 이중 결제)를 전액 환불한다.',
    flags: [{ name: 'payment', kind: 'uuid', help: '결제 id' }],
  },
  {
    name: 'confirm-evidence',
    summary:
      '크리에이터가 낸 조회수 캡처로 만든 계산(캡처 출처의 UNCONFIRMED 정산)을 운영자가 확인 완료로 확정한다. 장부·지급·환급은 사장님 확인과 같은 길이다. 캡처 자료는 사장님의 확인이나 48시간으로는 확정되지 않는다.',
    flags: [{ name: 'collaboration', kind: 'uuid', help: '협업 id' }],
  },
  {
    name: 'resolve-dispute',
    summary:
      '조회 자료에 이의가 걸려 멈춘 협업(DISPUTED 정산)을 처리한다. --views가 있으면 그 조회수로 다시 계산해, 없으면 계산 그대로 확정하고 협업을 SETTLED로 끝낸다. 블로그 협업(세는 단위 클릭)은 --views가 조회수가 아니라 클릭 수다.',
    flags: [
      { name: 'collaboration', kind: 'uuid', help: '협업 id' },
      {
        name: 'views',
        kind: 'int',
        help: '고친 조회수(블로그는 클릭 수, 없으면 계산 그대로)',
        optional: true,
      },
    ],
  },
  {
    name: 'resolve-delivery',
    summary:
      '사장님이 납품에 이의해 멈춘 협업을 끝낸다. confirm이면 납품을 확인한 것으로 치고(확인 행 CONFIRMED·OPERATOR) 이어 간다: 제공 혜택만은 바로 SETTLED, 돈이 있으면 집계·정산 작업을 다시 올린다. reject이면 보관액과 수수료를 사장님에게 전액 환급하고 REFUNDED로 끝낸다(제공 혜택만은 돈 없이 REFUNDED). reject는 알림을 보내지 않으니 이의 때 안내한 대로 직접 연락한다.',
    flags: [
      { name: 'collaboration', kind: 'uuid', help: '협업 id' },
      {
        name: 'decision',
        kind: 'text',
        help: 'confirm 또는 reject',
        choices: ['confirm', 'reject'],
      },
    ],
  },
  {
    name: 'resolve-report',
    summary:
      '신고를 처리 완료로 표시한다(처리 시각과 처리한 사람을 남긴다). 신고로 멈춘 협업은 확인한 뒤 resume으로 따로 푼다.',
    flags: [{ name: 'report', kind: 'uuid', help: '신고 id' }],
  },
  {
    name: 'unhide-content',
    summary:
      '신고로 숨겨진 대표 게시물의 숨김을 풀고 그 게시물의 열린 신고를 모두 처리 완료로 표시한다(다음 신고 한 건에 바로 다시 숨지 않게). 크리에이터가 지운 뒤여도 풀어서 같은 파일을 다시 올릴 수 있게 한다. 감사 기록(ops_audit_logs)에 대상 게시물과 처리한 신고 수가 남는다.',
    flags: [{ name: 'post', kind: 'uuid', help: '대표 게시물 id' }],
  },
  {
    name: 'delete-content',
    summary:
      '대표 게시물을 지우고 그 크리에이터의 남은 게시물 순서를 1번부터 다시 매기며, 사진·첫 화면 그림·영상 파일을 지우고(실패해도 게시물은 지워진 채) 열린 신고를 모두 처리 완료로 표시한다. 감사 기록(ops_audit_logs)에 대상 게시물과 처리한 신고 수가 남는다.',
    flags: [{ name: 'post', kind: 'uuid', help: '대표 게시물 id' }],
  },
  {
    name: 'resolve-content-reports',
    summary:
      '대표 게시물의 열린 신고만 처리 완료로 표시한다(게시물을 숨기거나 지우거나 숨김을 풀지 않는다). 감사 기록(ops_audit_logs)에 대상 게시물과 처리한 신고 수가 남는다.',
    flags: [{ name: 'post', kind: 'uuid', help: '대표 게시물 id' }],
  },
  {
    name: 'show-conversation',
    summary:
      '신고를 확인하려고 대화방의 최근 메시지를 출력한다(기본 50개, 최대 200개). 대화를 읽은 사실이 감사 기록(ops_audit_logs)에 남는다.',
    flags: [
      { name: 'conversation', kind: 'uuid', help: '대화방 id' },
      {
        name: 'limit',
        kind: 'int',
        help: '메시지 수(기본 50, 최대 200)',
        optional: true,
      },
    ],
  },
  {
    name: 'clear-creator-text',
    summary:
      '크리에이터가 프로필에 쓴 소개(bio) 또는 네이버 블로그 아이디(blog)를 지운다(신고로 확인한 연락처·남의 블로그 등). 다른 칸은 건드리지 않고, 감사 기록(ops_audit_logs)에 누구의 어느 칸을 지웠는지만 남긴다(지운 글은 남기지 않는다).',
    flags: [
      { name: 'user', kind: 'uuid', help: '크리에이터의 사용자 id' },
      {
        name: 'field',
        kind: 'text',
        help: 'bio(소개) 또는 blog(블로그 아이디)',
        choices: ['bio', 'blog'],
      },
    ],
  },
  {
    name: 'unbind-channel',
    summary:
      '크리에이터가 쇼츠 제출 때 묶인 유튜브 채널을 푼다(채널을 잘못 묶었거나 채널을 바꿔야 할 때). 풀면 그 크리에이터는 다른 채널의 영상을 다시 낼 수 있고, 풀린 채널은 다른 사람이 묶을 수 있다. 이미 낸 쇼츠 협업과 돈은 건드리지 않는다. 묶인 채널이 없어도 오류 없이 끝나며 감사 기록(ops_audit_logs)에는 크리에이터 id와 풀었는지만 남는다(채널 id는 남기지 않는다).',
    flags: [
      { name: 'creator', kind: 'uuid', help: '크리에이터의 사용자 id' },
      {
        name: 'platform',
        kind: 'text',
        help: 'YOUTUBE',
        choices: ['YOUTUBE'],
      },
    ],
  },
  {
    name: 'resume-deletion',
    summary:
      '멈추거나 실패한 회원 탈퇴 정리를 다시 돌린다. 요청 뒤에 보관 금액이 생겨 멈춘(BLOCKED) 탈퇴는 협업과 돈을 확인한 뒤 풀고(정리 전에 막는 사유를 다시 본다), 재시도를 다 쓰고 실패한 탈퇴는 원인을 고친 뒤 다시 올린다. 이미 끝난 탈퇴는 다시 돌리지 않는다. 감사 기록(ops_audit_logs)에 사용자 id와 이전 상태가 남는다.',
    // 탈퇴 정리는 사람 확인 뒤 서버에서 다시 돌리는 운영 일이라 관리자 웹에 올리지 않는다(역할 표를 건드리지 않는다).
    cliOnly: true,
    flags: [{ name: 'user', kind: 'uuid', help: '탈퇴를 요청한 사용자 id' }],
  },
  {
    name: 'suspend-user',
    summary:
      '사용자의 이용을 정지한다. 정지된 사용자는 앱의 모든 요청과 실시간 연결이 막히고(로그아웃과 회원 탈퇴만 된다), 새 사람에게 가게·크리에이터 카드로 보이지 않는다. 진행 중인 협업과 보관 중인 돈, 정산·지급·환급 작업은 그대로 간다(멈추려면 halt를 따로 쓴다). 이미 정지돼 있으면 아무것도 바꾸지 않는다. 정지 사유는 --reason으로 감사 기록(ops_audit_logs)에만 남고 사용자에게는 보이지 않는다.',
    flags: [{ name: 'user', kind: 'uuid', help: '정지할 사용자 id' }],
  },
  {
    name: 'suspend-reported-user',
    summary:
      '사용자 신고가 가리키는 사용자의 이용을 정지한다(관리자 웹 신고 화면의 "이용 정지"). 사용자 id 대신 신고 id를 받는다. 대화방·게시물 신고는 거절한다. 정지의 효과와 감사 기록은 suspend-user와 같고, 감사 기록에 신고 id도 남는다. 신고를 처리 완료로 표시하지는 않는다(resolve-report가 따로 한다).',
    flags: [{ name: 'report', kind: 'uuid', help: '사용자 신고 id' }],
  },
  {
    name: 'unsuspend-user',
    summary:
      '사용자의 이용 정지를 푼다(최대 5초 안에 다시 쓸 수 있다). 정지돼 있지 않으면 아무것도 바꾸지 않는다. 감사 기록(ops_audit_logs)에 남는다.',
    flags: [{ name: 'user', kind: 'uuid', help: '정지를 풀 사용자 id' }],
  },
  {
    name: 'show',
    summary:
      '협업의 단계, 세는 단위(조회수·클릭), 블로그의 추적 링크(코드 앞 4자만)·누적 클릭·글에서 링크를 찾았는지, 쇼츠의 현재 묶인 유튜브 채널, 장부 계정별 잔액, 결제·지급·환급 상태, 정산 상태·자료 출처·캡처·이의 사유를 보여 준다(읽기 전용). 정산 확정 30일 뒤 쇼츠 숫자를 지웠으면 "보관 기간이 지나 숫자를 지웠어요"가 함께 나온다.',
    readOnly: true,
    flags: [{ name: 'collaboration', kind: 'uuid', help: '협업 id' }],
  },
  {
    name: 'operator-add',
    summary:
      '관리자 웹 운영자 계정을 만들고, 처음 설정에 쓸 설정 코드(24자, 24시간 유효)를 한 번만 출력한다. 코드는 다시 볼 수 없고 DB에는 해시만 남는다. 감사 기록에는 아이디와 역할만 남는다.',
    cliOnly: true,
    flags: [
      {
        name: 'login',
        kind: 'text',
        help: '아이디(영어 소문자·숫자·점·하이픈 3~40자)',
      },
      { name: 'name', kind: 'text', help: '표시 이름(40자 이하)' },
      {
        name: 'role',
        kind: 'text',
        help: 'VIEWER, OPERATOR 또는 ADMIN',
        choices: ['VIEWER', 'OPERATOR', 'ADMIN'],
      },
    ],
  },
  {
    name: 'operator-disable',
    summary:
      '운영자 계정을 끄고 그 계정의 로그인 세션을 모두 끝낸다. 남은 설정 코드도 무효가 된다.',
    cliOnly: true,
    flags: [{ name: 'login', kind: 'text', help: '아이디' }],
  },
  {
    name: 'operator-reset',
    summary:
      '운영자의 암호와 인증 앱(TOTP) 등록을 지우고 새 설정 코드(24자, 24시간 유효)를 한 번만 출력한다. 로그인 세션은 모두 끝난다. 꺼진 계정은 꺼진 채로 둔다.',
    cliOnly: true,
    flags: [{ name: 'login', kind: 'text', help: '아이디' }],
  },
  {
    name: 'post-note',
    summary:
      '열린(OPEN) 대화방에 "Cora 운영팀: …" 안내 줄을 남기고 두 사람 모두에게 푸시한다(방별 알림 끄기와 상관없이). 글은 앞뒤 공백을 지운 뒤 1~500자, 제어 문자는 쓸 수 없다. 감사 기록에는 대화방 id와 글자 수만 남는다(글은 메시지에만 있다).',
    flags: [
      { name: 'conversation', kind: 'uuid', help: '대화방 id' },
      { name: 'text', kind: 'text', help: '보낼 글(1~500자)' },
    ],
  },
  {
    name: 'place-link-revoke',
    summary:
      '잘못 붙은 가게-장소 연결(연결됨·대기)을 해제한다(REVOKED). 해제한 연결은 사장님에게 카드로 보이지 않고, 기계가 다시 붙이지 않는다(다시 붙이려면 place-link-link). 감사 기록에는 연결 id만 남는다.',
    cliOnly: true,
    flags: [{ name: 'link', kind: 'uuid', help: '연결 id' }],
  },
  {
    name: 'place-link-link',
    summary:
      '가게에 장소를 운영자가 직접 연결한다(OPERATOR·LINKED). 거절·해제된 연결도 되살린다. 그 장소가 다른 가게에 이미 연결돼 있으면 거절한다(먼저 place-link-revoke). 감사 기록에는 가게 id와 출처만 남는다(외부 ID·글 주소는 남기지 않는다).',
    cliOnly: true,
    flags: [
      { name: 'store', kind: 'uuid', help: '가게 id' },
      {
        name: 'source',
        kind: 'text',
        help: 'NAVER_PLACE, KAKAO_PLACE, GOOGLE_PLACE, INSTAGRAM_LOCATION 또는 POST_URL',
        choices: [
          'NAVER_PLACE',
          'KAKAO_PLACE',
          'GOOGLE_PLACE',
          'INSTAGRAM_LOCATION',
          'POST_URL',
        ],
      },
      {
        name: 'external',
        kind: 'text',
        help: '외부 장소 ID 또는 게시글 주소',
      },
    ],
  },
];

import { SetMetadata } from '@nestjs/common';

// 탈퇴를 막는 사유의 코드. 앱은 코드가 아니라 서버가 보낸 문구를 그대로 보여 준다.
export type DeletionBlocker = 'MONEY_HELD' | 'PAYOUT_PENDING';

// 막는 사유 하나와 사용자에게 보일 문구. 문구는 막는 사정(받을 계좌가 있는지, 송금 날짜)을 아는 쪽이 만든다.
export interface DeletionBlockerFinding {
  blocker: DeletionBlocker;
  message: string;
}

// 기능 모듈이 탈퇴 때 할 일을 맡기는 모양. 기능 모듈은 이 파일만 알고, 탈퇴 모듈은 기능 모듈 안쪽을 모른다.
export interface AccountDeletionParticipant {
  // 정리 순서와 오류 기록에 쓰는 이름. 참여자끼리 겹치지 않아야 한다(시작할 때 확인한다).
  readonly name: string;
  // 작은 수가 먼저 정리된다. 같으면 이름 순이다. 다른 행이 이 참여자의 행을 가리킬 때(FK RESTRICT)
  // 가리키는 쪽의 참여자가 더 작은 수를 가져야 한다. 기본값은 DEFAULT_DELETION_ORDER.
  readonly order?: number;
  // 탈퇴를 막는 사유. 요청 때와 정리 작업이 시작할 때 두 번 불린다(그 사이 상대가 수락·결제할 수 있어서).
  blockers(userId: string): Promise<DeletionBlockerFinding[]>;
  // 몇 번 불려도 결과가 같아야 한다(정리 도중 서버가 죽으면 처음부터 다시 돈다).
  cleanup(userId: string): Promise<void>;
}

export const DEFAULT_DELETION_ORDER = 100;

// 참여자 클래스에 붙이면 탈퇴 모듈이 모든 모듈의 공급자 가운데서 찾아 등록한다.
// Nest에는 같은 토큰으로 여러 공급자를 모으는 기능이 없어 DiscoveryService로 모은다(DeletionParticipantRegistry).
// 붙이는 것을 잊으면 탈퇴 때 그 모듈의 정리가 조용히 빠지므로, 등록된 이름 집합을 시험이 고정한다.
export const ACCOUNT_DELETION_PARTICIPANT = 'ACCOUNT_DELETION_PARTICIPANT';
export const DeletionParticipant = (): ClassDecorator =>
  SetMetadata(ACCOUNT_DELETION_PARTICIPANT, true);

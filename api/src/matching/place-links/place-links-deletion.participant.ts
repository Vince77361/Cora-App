import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { PlaceLinksService } from './place-links.service';

// 탈퇴한 사장님 가게의 네이버 장소 연결과 대기를 모두 해제한다. 풀지 않으면 그 장소가 탈퇴한 가게에 LINKED로 영구히 묶여
// (장소는 한 가게에만 LINKED인 부분 유일 인덱스) 다시 가입한 사장님이나 가게를 넘겨받은 사람이 연결할 때 LINKED_ELSEWHERE가 난다.
// order 55: 가게를 DRAFT로 내리고 익명화하는 stores(60)보다 앞이다. 가게 행은 익명화 뒤에도 owner로 찾아지지만,
// 가게 정리가 deleted_at을 채우도록 바뀌어도 이 정리가 빠지지 않게 가게가 멀쩡할 때 먼저 푼다.
// 해제는 행의 상태만 바꾸고 알림·감사 기록을 만들지 않아, 알림 정리(40)와 순서가 얽히지 않는다.
@DeletionParticipant()
@Injectable()
export class PlaceLinksDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'place-links';
  readonly order = 55;

  constructor(private readonly placeLinks: PlaceLinksService) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  // 해제는 LINKED·PENDING만 REVOKED로 바꾸므로 몇 번 불려도 같다. 거절한 줄은 거절로 남는다.
  cleanup(userId: string): Promise<void> {
    return this.placeLinks.revokeAllForDeletedOwner(userId);
  }
}

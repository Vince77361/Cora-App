import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { ChannelBindingsRepository } from './channel-bindings.repository';

// 유튜브 채널 묶음을 행째 지운다. 처리방침이 "탈퇴 시 삭제"라고 약속하고, 채널 id가 남아 있으면 같은 사람이 다시 가입하거나
// 운영자가 탈퇴로 정리한 계정의 진짜 주인이 그 채널을 새 계정에 묶지 못한다(이미 쓰는 채널이라고 거절된다).
// 이 표는 정산 증빙이 아니다(협업의 게시물 식별은 collaborations.post_key에 따로 있다). 그래서 지워도 돈 기록은 그대로다.
// 프로필 참여자(order 60)와 같은 층이지만 서로 기다리지 않는다. 이름 순으로 먼저 돈다.
@DeletionParticipant()
@Injectable()
export class ChannelBindingsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'channel-bindings';
  readonly order = 60;

  constructor(private readonly bindings: ChannelBindingsRepository) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    await this.bindings.deleteAllOfCreator(userId);
  }
}

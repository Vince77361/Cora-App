import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { DeletionParticipantRegistry } from './deletion-participant.registry';

// 탈퇴 참여자를 모으는 곳. 기능 모듈은 이 모듈을 import하지 않아도 된다(데코레이터만 붙이면 찾아 모은다).
@Module({
  imports: [DiscoveryModule],
  providers: [DeletionParticipantRegistry],
  exports: [DeletionParticipantRegistry],
})
export class AccountDeletionParticipantsModule {}

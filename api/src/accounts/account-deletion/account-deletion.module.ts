import { Module, OnModuleInit } from '@nestjs/common';
import { AccountDeletionParticipantsModule } from '../../core/account-deletion/account-deletion-participants.module';
import { AuthModule } from '../../core/auth/auth.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobsModule } from '../../core/jobs/jobs.module';
import { RealtimeModule } from '../../core/realtime/realtime.module';
import { AccountDeletionController } from './account-deletion.controller';
import { AccountDeletionHandler } from './account-deletion.handler';
import { AccountDeletionRepository } from './account-deletion.repository';
import { AccountDeletionService } from './account-deletion.service';

// 회원 탈퇴. 기능 모듈의 정리는 각 모듈이 만든 참여자(@DeletionParticipant)가 맡고, 이 모듈은 순서·재시도·인증 계정 삭제를 맡는다.
@Module({
  imports: [
    AccountDeletionParticipantsModule,
    AuthModule,
    IntegrationsModule,
    JobsModule,
    RealtimeModule,
  ],
  controllers: [AccountDeletionController],
  providers: [
    AccountDeletionService,
    AccountDeletionRepository,
    AccountDeletionHandler,
  ],
  // 운영 명령(resume-deletion)이 쓴다.
  exports: [AccountDeletionService],
})
export class AccountDeletionModule implements OnModuleInit {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly handler: AccountDeletionHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register('account-deletion', (payload, context) =>
      this.handler.run(payload, context),
    );
  }
}

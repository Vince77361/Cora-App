import { Module, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersModule } from '../../accounts/users/users.module';
import { CollaborationsModule } from '../../collab/collaborations/collaborations.module';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { JobsModule, workerEnabled } from '../../core/jobs/jobs.module';
import { SnsCallbacksController } from './sns-callbacks.controller';
import { SnsConnectionsController } from './sns-connections.controller';
import { SnsConnectionsDeletionParticipant } from './sns-connections-deletion.participant';
import { SnsConnectionsReader } from './sns-connections.reader';
import { SnsConnectionsRepository } from './sns-connections.repository';
import { SnsConnectionsService } from './sns-connections.service';
import { SnsMetricsService } from './sns-metrics.service';
import { SnsOauthReturnController } from './sns-oauth-return.controller';
import { SNS_SECRET_BOX } from './sns-secret-box';

export { SNS_SECRET_BOX };

// 토큰 갱신은 매일 한국 시간 04:00. 새벽이라 사용자가 거의 없고, 낮의 읽기 직전 갱신과 겹치지 않는다.
const TOKEN_REFRESH_HOUR_KST = 4;
const TOKEN_REFRESH_KEY = 'sns-token-refresh-daily';

// SNS_TOKEN_KEY로 만든 상자. 키가 없으면 isConfigured()가 false이고, 토큰을 여는 순간 서비스가 오류를 던진다
// (개발에서는 키 없이 시작할 수 있고, 운영은 켜 둔 플랫폼이 있으면 loadEnv가 키 없이는 시작을 거부한다).
export const snsSecretBoxProvider = {
  provide: SNS_SECRET_BOX,
  inject: [ConfigService],
  useFactory: (config: ConfigService): SecretBox =>
    new SecretBox(config.get<string>('SNS_TOKEN_KEY')),
};

// UsersModule·CollaborationsModule은 이 모듈을 import하지 않는다(역할 확인과 협업 읽기만 하는 아래쪽 모듈이라 순환이 없다).
// 서비스는 읽기 면(SnsConnectionsReader)만 알고, 구현은 Prisma 저장소 하나다(useExisting이라 인스턴스도 하나).
// PrismaService는 전역 PrismaModule이 제공하므로 따로 import하지 않는다.
@Module({
  imports: [IntegrationsModule, UsersModule, CollaborationsModule, JobsModule],
  controllers: [
    SnsConnectionsController,
    SnsCallbacksController,
    SnsOauthReturnController,
  ],
  providers: [
    SnsMetricsService,
    SnsConnectionsService,
    SnsConnectionsDeletionParticipant,
    snsSecretBoxProvider,
    SnsConnectionsRepository,
    { provide: SnsConnectionsReader, useExisting: SnsConnectionsRepository },
  ],
  exports: [SnsMetricsService, SnsConnectionsService],
})
export class SnsMetricsModule implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly scheduler: JobScheduler,
    private readonly connections: SnsConnectionsService,
    private readonly config: ConfigService,
  ) {}

  // 처리기는 작업 큐의 표에 올린다(jobs 모듈은 기능 모듈을 모른다).
  onModuleInit(): void {
    this.registry.register('sns-token-refresh', () =>
      this.connections.refreshDue(),
    );
  }

  // 모든 모듈의 처리기 등록이 끝난 뒤에 반복 작업을 올린다. 같은 jobKey라 서버를 켤 때마다 불러도 하나다.
  // 작업자가 꺼진 프로세스(운영 명령)는 작업을 실행하지 않으므로 올리지도 않는다: 큐(Redis)에 닿을 필요가 없게.
  async onApplicationBootstrap(): Promise<void> {
    if (
      !workerEnabled(
        this.config.get<string>('JOBS_WORKER'),
        process.env.JOBS_WORKER,
      )
    ) {
      return;
    }
    await this.scheduler.repeatDaily('sns-token-refresh', {
      hourKst: TOKEN_REFRESH_HOUR_KST,
      jobKey: TOKEN_REFRESH_KEY,
    });
  }
}

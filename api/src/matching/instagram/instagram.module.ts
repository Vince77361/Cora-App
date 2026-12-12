import { Module, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { JobsModule, workerEnabled } from '../../core/jobs/jobs.module';
import { UsersModule } from '../../accounts/users/users.module';
import { SnsMetricsModule } from '../sns-metrics';
import { InstagramController } from './instagram.controller';
import { InstagramDeletionParticipant } from './instagram-deletion.participant';
import { InstagramRepository } from './instagram.repository';
import { InstagramService } from './instagram.service';

// 팔로워 수 갱신은 매일 한국 시간 04:00. 새벽이라 사용자가 거의 없고, 조회가 몰리는 낮 시간대를 피한다.
const FOLLOWERS_REFRESH_HOUR_KST = 4;
const FOLLOWERS_REFRESH_KEY = 'followers-daily';

// CreatorsModule은 이 모듈을 import하지 않는다(순환 방지). 크리에이터 요약의 instagramConnected와 followers는
// CreatorsRepository가 연결 테이블을 관계로 읽는다.
@Module({
  imports: [
    IntegrationsModule,
    UsersModule,
    CreatorsModule,
    // 인스타그램 토큰은 SNS 연결(sns_connections)에서 받는다. SnsMetricsModule은 이 모듈을 import하지 않아 순환이 없다.
    SnsMetricsModule,
    JobsModule,
  ],
  controllers: [InstagramController],
  providers: [
    InstagramService,
    InstagramRepository,
    InstagramDeletionParticipant,
  ],
  // 설정 카드·옛 길 조회수 등이 거울의 아이디·팔로워를 읽는다.
  exports: [InstagramService],
})
export class InstagramModule implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly scheduler: JobScheduler,
    private readonly instagram: InstagramService,
    private readonly config: ConfigService,
  ) {}

  // 처리기는 작업 큐의 표에 올린다(jobs 모듈은 기능 모듈을 모른다).
  onModuleInit(): void {
    this.registry.register('instagram-followers-refresh', () =>
      this.instagram.refreshStaleFollowers(),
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
    await this.scheduler.repeatDaily('instagram-followers-refresh', {
      hourKst: FOLLOWERS_REFRESH_HOUR_KST,
      jobKey: FOLLOWERS_REFRESH_KEY,
    });
  }
}

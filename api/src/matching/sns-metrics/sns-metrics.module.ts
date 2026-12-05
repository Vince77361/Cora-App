import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersModule } from '../../accounts/users/users.module';
import { CollaborationsModule } from '../../collab/collaborations/collaborations.module';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { SnsConnectionsReader } from './sns-connections.reader';
import { SnsConnectionsRepository } from './sns-connections.repository';
import { SnsConnectionsService } from './sns-connections.service';
import { SnsMetricsService } from './sns-metrics.service';
import { SNS_SECRET_BOX } from './sns-secret-box';

export { SNS_SECRET_BOX };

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
  imports: [IntegrationsModule, UsersModule, CollaborationsModule],
  providers: [
    SnsMetricsService,
    SnsConnectionsService,
    snsSecretBoxProvider,
    SnsConnectionsRepository,
    { provide: SnsConnectionsReader, useExisting: SnsConnectionsRepository },
  ],
  exports: [SnsMetricsService, SnsConnectionsService],
})
export class SnsMetricsModule {}

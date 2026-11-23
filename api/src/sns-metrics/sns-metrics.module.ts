import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecretBox } from '../common/crypto/secret-box';
import { IntegrationsModule } from '../integrations/integrations.module';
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

// SnsConnectionsReader의 provider는 여기서 연결하지 않았다: 구현(SnsConnectionsRepository)은 3번 작업이 만든다.
// 3번이 끝난 뒤 `{ provide: SnsConnectionsReader, useExisting: SnsConnectionsRepository }`를 더한다(5번 작업이 모듈을 가져다 쓰기 전).
@Module({
  imports: [IntegrationsModule],
  providers: [SnsMetricsService, snsSecretBoxProvider],
  exports: [SnsMetricsService],
})
export class SnsMetricsModule {}

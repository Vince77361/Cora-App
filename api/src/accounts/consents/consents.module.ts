import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConsentGuard } from './consent.guard';
import { ConsentsController } from './consents.controller';
import { ConsentsRepository } from './consents.repository';
import { ConsentsService } from './consents.service';

@Module({
  controllers: [ConsentsController],
  providers: [
    ConsentsService,
    ConsentsRepository,
    // 전역 가드의 순서는 모듈이 읽힌 순서를 따른다. AppModule이 AuthModule을 먼저 가져오므로 인증 → 동의 순이다.
    // 순서가 어긋나면 ConsentGuard가 사용자를 모른다고 바로 멈춰 모든 e2e가 실패한다.
    { provide: APP_GUARD, useClass: ConsentGuard },
  ],
  // 다른 모듈은 ConsentsService만 쓴다(/me가 동의 필요 여부를 읽는다).
  exports: [ConsentsService],
})
export class ConsentsModule {}

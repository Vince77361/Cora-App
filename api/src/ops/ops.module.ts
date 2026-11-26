import { Module } from '@nestjs/common';
import { OperatorAccountsModule } from '../admin/operator-accounts.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { JobsModule } from '../jobs/jobs.module';
import { KeepModule } from '../keep/keep.module';
import { LedgerModule } from '../ledger/ledger.module';
import { PaymentsModule } from '../payments/payments.module';
import { ProductionModule } from '../production/production.module';
import { SafetyModule } from '../safety/safety.module';
import { SettlementsModule } from '../settlements/settlements.module';
import { OpsRepository } from './ops.repository';
import { OpsRunner } from './ops.runner';
import { OpsService } from './ops.service';

// 운영자가 서버에서 실행하는 명령(yarn ops). HTTP로 열지 않는다(컨트롤러 없음).
// 돈을 움직이는 일은 각 모듈의 서비스(정산·지급·환급·장부)를 거치고, 이 모듈은 순서와 감사 기록을 맡는다.
@Module({
  imports: [
    KeepModule,
    CollaborationsModule,
    // 운영자 계정 명령(operator-*). 계정 모듈은 OpsModule을 모르므로 순환이 없다.
    OperatorAccountsModule,
    // 운영팀 메시지(post-note)의 안내 줄과 그 전달. 대화 모듈은 OpsModule을 모르므로 순환이 없다.
    ConversationsModule,
    JobsModule,
    LedgerModule,
    PaymentsModule,
    ProductionModule,
    SafetyModule,
    SettlementsModule,
  ],
  providers: [OpsService, OpsRepository, OpsRunner],
  exports: [OpsRunner],
})
export class OpsModule {}

import { Module } from '@nestjs/common';
import { AccountDeletionModule } from '../../accounts/account-deletion/account-deletion.module';
import { OperatorAccountsModule } from '../admin/operator-accounts.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { CollaborationsModule } from '../../collab/collaborations/collaborations.module';
import { ConversationsModule } from '../../collab/conversations/conversations.module';
import { JobsModule } from '../../core/jobs/jobs.module';
import { KeepModule } from '../../collab/keep/keep.module';
import { LedgerModule } from '../../money/ledger/ledger.module';
import { PaymentsModule } from '../../money/payments/payments.module';
import { SafetyModule } from '../../collab/safety/safety.module';
import { PlaceLinksModule } from '../../matching/place-links/place-links.module';
import { SettlementsModule } from '../../money/settlements/settlements.module';
import { UsersModule } from '../../accounts/users/users.module';
import { AuthModule } from '../../core/auth/auth.module';
import { RealtimeModule } from '../../core/realtime/realtime.module';
import { OpsRepository } from './ops.repository';
import { OpsRunner } from './ops.runner';
import { OpsService } from './ops.service';

// 운영자가 서버에서 실행하는 명령(yarn ops). HTTP로 열지 않는다(컨트롤러 없음).
// 돈을 움직이는 일은 각 모듈의 서비스(정산·지급·환급·장부)를 거치고, 이 모듈은 순서와 감사 기록을 맡는다.
@Module({
  imports: [
    // 멈추거나 실패한 회원 탈퇴 정리를 다시 돌리는 명령(resume-deletion). 탈퇴 모듈은 OpsModule을 모르므로 순환이 없다.
    AccountDeletionModule,
    KeepModule,
    CollaborationsModule,
    // 운영자 계정 명령(operator-*). 계정 모듈은 OpsModule을 모르므로 순환이 없다.
    OperatorAccountsModule,
    // 운영팀 메시지(post-note)의 안내 줄과 그 전달. 대화 모듈은 OpsModule을 모르므로 순환이 없다.
    ConversationsModule,
    // 숨긴·지운 대표 게시물을 고치는 명령(unhide-content 등). 크리에이터 모듈은 OpsModule을 모르므로 순환이 없다.
    CreatorsModule,
    JobsModule,
    LedgerModule,
    PaymentsModule,
    // 가게-장소 연결을 고치는 명령(place-link-*). 연결 모듈은 OpsModule을 모르므로 순환이 없다.
    PlaceLinksModule,
    SafetyModule,
    SettlementsModule,
    // 이용 정지·해제 명령(suspend-user 등). 사용자 모듈은 OpsModule을 모르므로 순환이 없다.
    UsersModule,
    // 정지·해제 뒤 이 프로세스의 정지 기억을 지우고(AuthModule) 이미 붙은 소켓을 끊는다(RealtimeModule). 둘 다 OpsModule을 모른다.
    AuthModule,
    RealtimeModule,
  ],
  providers: [OpsService, OpsRepository, OpsRunner],
  exports: [OpsRunner],
})
export class OpsModule {}

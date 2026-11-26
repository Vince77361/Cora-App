import { Module } from '@nestjs/common';
import {
  newSetupCode,
  OperatorAccountsService,
  SETUP_CODE_GENERATOR,
} from './operator-accounts.service';
import { OperatorsRepository } from './operators.repository';

// 운영자 계정을 만들고 끄고 재설정하는 작은 모듈. 운영 명령(OpsModule)과 관리자 웹(AdminModule)이 import한다
// (AdminModule → OpsModule → OperatorAccountsModule 한 방향, 순환 없음).
// OperatorsRepository도 내보내 관리자 웹의 로그인·세션이 저장소를 따로 등록하지 않고 같은 것을 쓰게 한다.
@Module({
  providers: [
    OperatorsRepository,
    OperatorAccountsService,
    { provide: SETUP_CODE_GENERATOR, useValue: () => newSetupCode() },
  ],
  exports: [OperatorAccountsService, OperatorsRepository],
})
export class OperatorAccountsModule {}

import { Controller, Delete, HttpCode } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { AccountDeletionService } from './account-deletion.service';
import { AccountDeletionRequestedModel } from './dto/account-deletion-requested.model';

@ApiBearerAuth()
@Controller('me')
export class AccountDeletionController {
  constructor(private readonly deletion: AccountDeletionService) {}

  // 약관에 동의하지 않은 사용자도 탈퇴할 수 있어야 해서 ConsentGuard의 허용 목록에 있다.
  @Delete()
  @HttpCode(202)
  @ApiOperation({ operationId: 'deleteMe' })
  @ApiAcceptedResponse({ type: AccountDeletionRequestedModel })
  @ApiConflictResponse({
    description:
      '탈퇴를 막는 사유가 있다. message는 사용자에게 그대로 보이는 문구이고 details.blockers는 MONEY_HELD | PAYOUT_PENDING 목록이다.',
  })
  delete(
    @CurrentUser() user: AuthUser,
  ): Promise<AccountDeletionRequestedModel> {
    return this.deletion.request(user.userId);
  }
}

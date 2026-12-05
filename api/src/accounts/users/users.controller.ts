import { Body, Controller, Get, HttpCode, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { ConsentsService } from '../consents/consents.service';
import { MeModel } from './dto/me.model';
import { UpdateRoleDto } from './dto/update-role.dto';
import { MeBasics, UsersService } from './users.service';

@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly consents: ConsentsService,
  ) {}

  // 앱이 로그인 직후 한 번에 동의 필요 여부까지 알 수 있도록 /me 응답에 동의 상태를 붙인다.
  private async withConsent(basics: MeBasics): Promise<MeModel> {
    return { ...basics, ...(await this.consents.status(basics.id)) };
  }

  // operationId는 생성되는 Dart 메서드 이름이 되므로 명시해 고정한다.
  @Get()
  @ApiOperation({ operationId: 'getMe' })
  @ApiOkResponse({ type: MeModel })
  async getMe(@CurrentUser() user: AuthUser): Promise<MeModel> {
    return this.withConsent(await this.users.getMe(user.userId));
  }

  @Patch('role')
  @HttpCode(200)
  @ApiOperation({ operationId: 'updateMyRole' })
  @ApiOkResponse({ type: MeModel })
  async setRole(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateRoleDto,
  ): Promise<MeModel> {
    return this.withConsent(await this.users.setRole(user.userId, dto.role));
  }
}

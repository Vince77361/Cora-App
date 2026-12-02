import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { SettingsSummaryModel } from './dto/settings-summary.model';
import { SettingsService } from './settings.service';

@ApiBearerAuth()
@Controller('me/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({
    operationId: 'getSettingsSummary',
    summary:
      '계정·설정 첫 화면 요약. 카드, 인스타그램, 켜진 알림 수, 지급 계좌(크리에이터), 보관함 수. 역할을 안 골랐으면 409.',
  })
  @ApiOkResponse({ type: SettingsSummaryModel })
  getSummary(@CurrentUser() user: AuthUser): Promise<SettingsSummaryModel> {
    return this.settings.getSummary(user.userId);
  }
}

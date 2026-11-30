import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { CardDetailsService } from './card-details.service';
import { CreatorPublicProfileModel } from './dto/card-details.model';

@ApiBearerAuth()
@Controller()
export class CardDetailsController {
  constructor(private readonly details: CardDetailsService) {}

  @Get('creators/:id/profile')
  @ApiOperation({
    operationId: 'getCreatorProfile',
    summary:
      '크리에이터 공개 프로필(사장님). 가게 계정만 열 수 있고, 본인·차단·그 업종을 피하는 크리에이터는 404. 내 결정(넘김 등)과 상관없다.',
  })
  @ApiOkResponse({ type: CreatorPublicProfileModel })
  getCreatorProfile(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CreatorPublicProfileModel> {
    return this.details.getCreatorProfile(user.userId, id);
  }
}

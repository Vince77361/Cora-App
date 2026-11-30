import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { SaveRetrospectiveDto } from './dto/save-retrospective.dto';
import { RetrospectiveModel } from './dto/retrospective.model';
import { RetrospectivesService } from './retrospectives.service';

@ApiBearerAuth()
@Controller('collaborations/:id/retrospective')
export class RetrospectivesController {
  constructor(private readonly retrospectives: RetrospectivesService) {}

  @Get()
  @ApiOperation({
    operationId: 'getMyRetrospective',
    summary:
      '내가 쓴 회고(나만 보는 기록). 아직 쓰지 않았거나, 당사자가 아니거나, 상대의 것만 있으면 404.',
  })
  @ApiOkResponse({ type: RetrospectiveModel })
  getMine(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<RetrospectiveModel> {
    return this.retrospectives.getMine(user.userId, id);
  }

  @Put()
  @ApiOperation({
    operationId: 'saveMyRetrospective',
    summary:
      '내 회고를 저장하거나 고친다(당사자만, 정산이 끝난 협업만 — 아니면 409). 내 역할의 항목이 아니면 400. 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 응답의 newProposal이 "새 제안 만들기"가 열 곳이다.',
  })
  @ApiOkResponse({ type: RetrospectiveModel })
  save(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: SaveRetrospectiveDto,
  ): Promise<RetrospectiveModel> {
    return this.retrospectives.save(user.userId, id, body);
  }
}

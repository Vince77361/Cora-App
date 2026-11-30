import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { DeliveriesService } from '../../money/settlements/deliveries.service';
import { CollaborationsService } from './collaborations.service';
import { CollaborationModel } from './dto/collaboration.model';
import { DisputeDeliveryDto } from './dto/dispute-delivery.dto';

// 링크 제출 뒤 사장님의 납품 확인과 이의. 확인은 정산 모듈이 처리하고, 응답의 협업 모델은 이 모듈이 만든다(링크 제출 컨트롤러와 같은 이유).
@ApiBearerAuth()
@Controller('collaborations')
export class DeliveryController {
  constructor(
    private readonly deliveries: DeliveriesService,
    private readonly collaborations: CollaborationsService,
  ) {}

  @Post(':id/delivery/confirm')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'confirmDelivery',
    summary:
      '맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠를 확인한다("납품 확인"). 제공 혜택만 오퍼는 이때 끝나고, 돈이 있는 오퍼는 측정·정산 일정대로 지급된다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약이거나 확인할 수 없는 상태면 409.',
  })
  @ApiOkResponse({ type: CollaborationModel })
  async confirm(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<CollaborationModel> {
    await this.deliveries.confirmByCommissioner(user.userId, id);
    return this.collaborations.get(user.userId, id);
  }

  @Post(':id/delivery/dispute')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'disputeDelivery',
    summary:
      '맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠에 이의한다("문제가 있어요"). 확인 기한 안에 한 번만 할 수 있고, 협업이 멈추며 운영팀이 확인한다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약·기한이 지난 뒤·이미 확인하거나 이의한 뒤·멈춘 상태면 409.',
  })
  @ApiOkResponse({ type: CollaborationModel })
  async dispute(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: DisputeDeliveryDto,
  ): Promise<CollaborationModel> {
    await this.deliveries.dispute(user.userId, id, dto);
    return this.collaborations.get(user.userId, id);
  }
}

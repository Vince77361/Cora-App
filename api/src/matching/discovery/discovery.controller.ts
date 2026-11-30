import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiExtraModels,
  ApiOperation,
  getSchemaPath,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { DiscoveryService } from './discovery.service';
import { StoreInterestsService } from './store-interests.service';
import {
  DecisionResultModel,
  UndoneDecisionModel,
} from './dto/decision-result.model';
import {
  ListStoreInterestsQuery,
  StoreInterestCardModel,
} from './dto/store-interest.model';
import { PassReasonDto } from './dto/pass-reason.dto';
import { PutDecisionDto } from './dto/put-decision.dto';

@ApiBearerAuth()
@ApiExtraModels(UndoneDecisionModel)
@Controller('discovery')
export class DiscoveryController {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly storeInterests: StoreInterestsService,
  ) {}

  @Put('decisions')
  @ApiOperation({
    operationId: 'putDecision',
    summary:
      '하트(LIKE)·넘김(PASS)·저장(HOLD)을 저장한다. 사장님만 크리에이터에게(campaign 없음) 결정하며 협업을 만들지 않는다. 크리에이터의 가게 넘김은 PUT /discovery/store-passes/{storeId}를 쓴다.',
  })
  @ApiOkResponse({ type: DecisionResultModel })
  putDecision(
    @CurrentUser() user: AuthUser,
    @Body() body: PutDecisionDto,
  ): Promise<DecisionResultModel> {
    return this.discovery.decide(user.userId, body);
  }

  @Get('store-interests')
  @ApiOperation({
    operationId: 'listStoreInterests',
    summary:
      '사장님 저장함: tab=saved는 내가 저장한 크리에이터, tab=sent는 내가 하트를 보낸 크리에이터(서로 관심 표지 포함). 가게 계정만 쓴다. 보낸 제안은 GET /offers/proposals를 쓴다.',
  })
  @ApiOkResponse({ type: [StoreInterestCardModel] })
  listStoreInterests(
    @CurrentUser() user: AuthUser,
    @Query() query: ListStoreInterestsQuery,
  ): Promise<StoreInterestCardModel[]> {
    return this.storeInterests.list(user.userId, query.tab ?? 'saved');
  }

  @Put('decisions/pass-reason')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'putPassReason',
    summary:
      '넘긴 카드에 이유를 남긴다. 이유 없이 넘기는 것은 이 호출을 하지 않는 것이다.',
  })
  @ApiNoContentResponse()
  async putPassReason(
    @CurrentUser() user: AuthUser,
    @Body() body: PassReasonDto,
  ): Promise<void> {
    await this.discovery.setPassReason(user.userId, body);
  }

  @Delete('decisions/last')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'undoLastDecision',
    summary:
      '오늘(한국 날짜) 내가 가장 나중에 한 결정을 지운다. 오늘 한 결정이 없으면 본문 없이 200이다. 서로 관심이 된 결정(사장님은 하트를 보낸 크리에이터가 그 가게에 지원해 있을 때)은 409다.',
  })
  @ApiOkResponse({
    schema: {
      nullable: true,
      allOf: [{ $ref: getSchemaPath(UndoneDecisionModel) }],
    },
    description: '지운 결정의 대상. 되돌릴 것이 없으면 본문이 없다(null).',
  })
  undoLastDecision(
    @CurrentUser() user: AuthUser,
  ): Promise<UndoneDecisionModel | null> {
    return this.discovery.undoLast(user.userId);
  }

  @Put('store-passes/:storeId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'putStorePass',
    summary: '가게 카드를 넘긴다(가게 카드의 하트는 지원 API로 보낸다).',
  })
  @ApiNoContentResponse()
  async putStorePass(
    @CurrentUser() user: AuthUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ): Promise<void> {
    await this.discovery.passStore(user.userId, storeId);
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/current-user.decorator';
import type { AuthUser } from '../../auth/current-user.decorator';
import { GuideScenesDto } from './dto/guide-scenes.dto';
import { ProductionGuideModel } from './dto/production-guide.model';
import { GuidesService } from './guides.service';

@ApiBearerAuth()
@Controller('collaborations/:id/guide')
export class GuidesController {
  constructor(private readonly guides: GuidesService) {}

  @Get()
  @ApiOperation({
    operationId: 'getProductionGuide',
    summary:
      '기획 가이드(당사자만, 브랜드 계약만, 계약 체결 뒤). 크리에이터가 처음 읽으면 두 열과 제안 장면 세 개로 만든다. 브랜드는 검토 요청 전이면 장면이 비어 있고 행을 만들지 않는다. 브랜드 응답에는 크리에이터의 작업본이 없다.',
  })
  @ApiOkResponse({ type: ProductionGuideModel })
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<ProductionGuideModel> {
    return this.guides.get(user.userId, id);
  }

  @Put()
  @ApiOperation({
    operationId: 'saveProductionGuideDraft',
    summary:
      '나만 보는 초안 저장(크리에이터만). 작업본과 저장 시각만 바꾸고 단계도 알림도 건드리지 않는다. 횟수 제한이 없다. 더 고칠 수 없는 때는 409.',
  })
  @ApiOkResponse({ type: ProductionGuideModel })
  saveDraft(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: GuideScenesDto,
  ): Promise<ProductionGuideModel> {
    return this.guides.saveDraft(user.userId, id, body.scenes);
  }

  @Post('review-request')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'requestGuideReview',
    summary:
      '브랜드에 검토 요청(크리에이터만). 사본을 만들고 첫 요청이면 CONTRACTED에서 GUIDED로 올린다. 브랜드에게 알림이 간다. 더 고칠 수 없는 때와 동시에 온 두 번째 요청은 409.',
  })
  @ApiOkResponse({ type: ProductionGuideModel })
  requestReview(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: GuideScenesDto,
  ): Promise<ProductionGuideModel> {
    return this.guides.requestReview(user.userId, id, body.scenes);
  }

  @Post('revision-request')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'requestGuideRevision',
    summary:
      '방향 수정 요청(브랜드만). 수정 범위가 기획안 기준 1회이고 GUIDED이며 제출된 초안이 없고 요청한 적이 없을 때만, 아니면 409. 크리에이터에게 알림이 간다.',
  })
  @ApiOkResponse({ type: ProductionGuideModel })
  requestRevision(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<ProductionGuideModel> {
    return this.guides.requestRevision(user.userId, id);
  }
}

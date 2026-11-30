import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import {
  CampaignRecommendationsModel,
  PreviewCardsModel,
  StoreCreatorRecommendationsModel,
} from './dto/recommendations.model';
import { RecommendationsService } from './recommendations.service';

@ApiBearerAuth()
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}

  @Get('store-creators')
  @ApiOperation({
    operationId: 'listStoreCreatorRecommendations',
    summary:
      '사장님의 오늘 전체 둘러보기 크리에이터 카드(하루 최대 10장, 한국 시간 자정에 새로 채움)',
  })
  @ApiOkResponse({ type: StoreCreatorRecommendationsModel })
  listStoreCreators(
    @CurrentUser() user: AuthUser,
  ): Promise<StoreCreatorRecommendationsModel> {
    return this.recommendations.listStoreCreators(user.userId);
  }

  // 캠페인이 없어졌지만 경로·operationId·응답 모델 이름은 생성 클라이언트를 흔들지 않으려 그대로 둔다.
  @Get('campaigns')
  @ApiOperation({
    operationId: 'listCampaignRecommendations',
    summary: '크리에이터의 오늘 가게 추천',
  })
  @ApiOkResponse({ type: CampaignRecommendationsModel })
  listCampaigns(
    @CurrentUser() user: AuthUser,
  ): Promise<CampaignRecommendationsModel> {
    return this.recommendations.listCampaigns(user.userId);
  }

  @Get('preview')
  @ApiOperation({
    operationId: 'listPreviewCards',
    summary: '역할이 없는 사용자의 둘러보기 카드(읽기 전용)',
  })
  @ApiOkResponse({ type: PreviewCardsModel })
  listPreview(@CurrentUser() user: AuthUser): Promise<PreviewCardsModel> {
    return this.recommendations.listPreview(user.userId);
  }
}

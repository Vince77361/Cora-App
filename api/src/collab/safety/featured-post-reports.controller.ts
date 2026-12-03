import { Body, Controller, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { CreateFeaturedPostReportDto } from './dto/create-featured-post-report.dto';
import { FeaturedPostReportCreatedModel } from './dto/featured-post-report-created.model';
import { SafetyService } from './safety.service';

@ApiBearerAuth()
@Controller('featured-posts')
export class FeaturedPostReportsController {
  constructor(private readonly safety: SafetyService) {}

  @Post(':id/reports')
  @ApiOperation({
    operationId: 'reportFeaturedPost',
    summary:
      '광고주가 릴스·카드의 대표 게시물을 신고한다. 서로 다른 세 광고주가 신고하면 그 게시물은 숨겨지고 운영자에게 알림이 간다.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: '대표 게시물 id' })
  @ApiCreatedResponse({ type: FeaturedPostReportCreatedModel })
  @ApiForbiddenResponse({ description: '광고주 계정이 아니다.' })
  @ApiNotFoundResponse({
    description:
      '없거나 지워졌거나 숨겨진 게시물, 또는 올린 크리에이터가 나에게 보이지 않는다(형식이 틀려도 같다).',
  })
  @ApiConflictResponse({ description: '이미 신고한 콘텐츠예요.' })
  report(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: CreateFeaturedPostReportDto,
  ): Promise<FeaturedPostReportCreatedModel> {
    return this.safety.reportFeaturedPost(user.userId, id, body);
  }
}

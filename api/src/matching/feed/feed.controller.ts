import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { ListReelsQueryDto } from './dto/list-reels-query.dto';
import { RecordReelViewDto } from './dto/record-reel-view.dto';
import { ReelsPageModel } from './dto/reel-item.model';
import { FeedService } from './feed.service';

@ApiBearerAuth()
@Controller('feed/reels')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  @ApiOperation({
    operationId: 'listReels',
    summary:
      '광고주의 릴스 피드(대표 게시물 10개씩). 광고주 계정만(크리에이터 403, 가게 없으면 404). 이 순환에서 본 것은 빼고, 다 봤으면 순환 번호를 올려 처음부터. 끝이면 nextCursor가 null. 틀린 커서는 400.',
  })
  @ApiOkResponse({ type: ReelsPageModel })
  listReels(
    @CurrentUser() user: AuthUser,
    @Query() query: ListReelsQueryDto,
  ): Promise<ReelsPageModel> {
    return this.feed.listReels(user.userId, query.cursor);
  }

  @Post('views')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'recordReelView',
    summary:
      '릴스 한 칸에 1초 이상 머문 것을 본 기록으로 남긴다(지금 순환 번호, 이미 있으면 무시). 지금 보이지 않는 게시물이면 404.',
  })
  @ApiNoContentResponse()
  async recordView(
    @CurrentUser() user: AuthUser,
    @Body() dto: RecordReelViewDto,
  ): Promise<void> {
    await this.feed.recordView(user.userId, dto.postId);
  }
}

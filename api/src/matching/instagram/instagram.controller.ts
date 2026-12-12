import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { FeaturedPostDraftModel } from '../../accounts/creators/dto/featured-post-draft.model';
import { ImportInstagramPostsDto } from './dto/import-instagram-posts.dto';
import { InstagramConnectionModel } from './dto/instagram-connection.model';
import { InstagramPostModel } from './dto/instagram-post.model';
import { InstagramService } from './instagram.service';

// 연결·해제는 SNS 연결 API(/sns/connections/instagram)로 옮겼다(3단계 설계 5.2). 여기는 거울 표의 조회와 포트폴리오 가져오기만 남는다.
@ApiBearerAuth()
@Controller('instagram')
export class InstagramController {
  constructor(private readonly instagram: InstagramService) {}

  @Get('connection')
  @ApiOperation({ operationId: 'getInstagramConnection' })
  @ApiOkResponse({ type: InstagramConnectionModel })
  get(@CurrentUser() user: AuthUser): Promise<InstagramConnectionModel> {
    return this.instagram.getMine(user.userId);
  }

  @Get('posts')
  @ApiOperation({
    operationId: 'listInstagramPosts',
    summary: '연동한 인스타그램 계정의 게시물 목록(연동이 없으면 404)',
  })
  @ApiOkResponse({ type: [InstagramPostModel] })
  listPosts(@CurrentUser() user: AuthUser): Promise<InstagramPostModel[]> {
    return this.instagram.listPosts(user.userId);
  }

  @Post('posts/import')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'importInstagramPosts',
    summary:
      '고른 게시물의 파일을 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts)',
  })
  @ApiOkResponse({ type: [FeaturedPostDraftModel] })
  importPosts(
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportInstagramPostsDto,
  ): Promise<FeaturedPostDraftModel[]> {
    return this.instagram.importPosts(user.userId, dto.postIds);
  }
}

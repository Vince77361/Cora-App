import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { BlogImportService } from './blog-import.service';
import {
  BlogPhotoImportModel,
  BlogPostCandidateModel,
} from './dto/blog-post-candidate.model';
import { BlogVerificationModel } from './dto/blog-verification.model';
import { ImportBlogPhotosDto } from './dto/import-blog-photos.dto';

// 크리에이터 본인의 네이버 블로그(설계 Ruling 27). 경로에 남의 ID가 없고 로그인한 사용자 것만 다룬다.
// 크리에이터가 아니면 서비스가 403을 준다.
@ApiBearerAuth()
@Controller('creators/me/blog')
export class BlogImportController {
  constructor(private readonly blogImport: BlogImportService) {}

  @Post('verification')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'startBlogVerification',
    summary:
      '블로그 본인 확인 코드를 받는다(이미 있으면 같은 코드). 프로필에 블로그 아이디가 없으면 409',
  })
  @ApiOkResponse({ type: BlogVerificationModel })
  start(@CurrentUser() user: AuthUser): Promise<BlogVerificationModel> {
    return this.blogImport.startVerification(user.userId);
  }

  @Post('verification/check')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'checkBlogVerification',
    summary:
      '블로그 RSS의 소개글(채널 설명)에서 코드를 찾는다. 못 찾으면 200에 verified: false',
  })
  @ApiOkResponse({ type: BlogVerificationModel })
  check(@CurrentUser() user: AuthUser): Promise<BlogVerificationModel> {
    return this.blogImport.checkVerification(user.userId);
  }

  @Get('posts')
  @ApiOperation({
    operationId: 'listBlogPosts',
    summary:
      '본인 확인된 블로그의 최근 글(최대 20)과 사진 후보(글마다 최대 10). 저장하지 않는다. 확인 안 됨 403, 너무 자주 부르면 429',
  })
  @ApiOkResponse({ type: [BlogPostCandidateModel] })
  listPosts(@CurrentUser() user: AuthUser): Promise<BlogPostCandidateModel[]> {
    return this.blogImport.listPosts(user.userId);
  }

  @Post('posts/import')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'importBlogPhotos',
    summary:
      '고른 사진만 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts). 받지 못한 사진은 failed',
  })
  @ApiOkResponse({ type: BlogPhotoImportModel })
  importPhotos(
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportBlogPhotosDto,
  ): Promise<BlogPhotoImportModel> {
    return this.blogImport.importPhotos(user.userId, dto);
  }
}

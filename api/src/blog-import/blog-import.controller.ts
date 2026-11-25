import { Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/current-user.decorator';
import { BlogImportService } from './blog-import.service';
import { BlogVerificationModel } from './dto/blog-verification.model';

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
}

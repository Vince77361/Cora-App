import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../core/auth/public.decorator';
import { AppError } from '../../core/common/errors/app-error';
import { SkipRateLimit } from '../../core/common/rate-limit/rate-limit';
import type {
  ConnectPlatform,
  SnsCallbackKind,
} from '../../core/integrations/platform-metrics';
import type { SnsDeletionStatusModel } from './dto/sns-deletion-status.model';
import { SnsConnectionsService } from './sns-connections.service';
import { SnsPlatformPathPipe } from './sns-platform-path.pipe';

const CONFIRMATION_CODE = /^[0-9a-f]{32}$/;

// 플랫폼 서버가 부르는 주소라 앱 API 문서와 생성 클라이언트에 넣지 않는다(결제 웹훅과 같다).
// 로그인 없이 열려 있으므로 서명을 통과한 요청만 처리한다. 서명은 파싱된 본문이 아니라 받은 원문에 대한 것이다.
@ApiExcludeController()
@Controller('sns')
export class SnsCallbacksController {
  constructor(private readonly connections: SnsConnectionsService) {}

  // 플랫폼 서버가 같은 IP에서 몰려 보낼 수 있고, 한도에 걸려 통지를 놓치면 해제가 반영되지 않으므로 요청 수 제한에서 뺀다(서명이 막는다).
  @Public()
  @SkipRateLimit()
  @Post('callbacks/:platform/deauthorize')
  @HttpCode(200)
  async deauthorize(
    @Param('platform', new SnsPlatformPathPipe()) platform: ConnectPlatform,
    @Req() req: RawBodyRequest<Request>,
  ): Promise<Record<string, never>> {
    await this.receive(platform, 'DEAUTHORIZE', req);
    return {};
  }

  // Meta 규격이라 이 응답만 snake_case다.
  @Public()
  @SkipRateLimit()
  @Post('callbacks/:platform/data-deletion')
  @HttpCode(200)
  async dataDeletion(
    @Param('platform', new SnsPlatformPathPipe()) platform: ConnectPlatform,
    @Req() req: RawBodyRequest<Request>,
  ): Promise<{ url: string; confirmation_code: string }> {
    const deletion = await this.receive(platform, 'DATA_DELETION', req);
    if (deletion === null) {
      throw new AppError('INTERNAL', '삭제 요청을 처리하지 못했어요.');
    }
    return { url: deletion.url, confirmation_code: deletion.confirmationCode };
  }

  // 사용자가 Meta 화면에서 여는 주소라 로그인이 없다. 확인 코드가 32자 임의 값이라 맞히기 어렵지만
  // 요청 수 제한은 그대로 둔다(IP 기준).
  @Public()
  @Get('data-deletion/:code')
  async deletionStatus(
    @Param('code') code: string,
  ): Promise<SnsDeletionStatusModel> {
    const status = CONFIRMATION_CODE.test(code)
      ? await this.connections.deletionStatus(code)
      : null;
    if (status === null) {
      throw new AppError('NOT_FOUND', '삭제 요청을 찾을 수 없어요.');
    }
    return { status };
  }

  private async receive(
    platform: ConnectPlatform,
    kind: SnsCallbackKind,
    req: RawBodyRequest<Request>,
  ): Promise<{ url: string; confirmationCode: string } | null> {
    const headers: Record<string, string | undefined> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      headers[name] = Array.isArray(value) ? value[0] : value;
    }
    // 본문이 없으면 빈 문자열로 넘긴다: 서명 검증이 죽지 않고 거절(401)로 끝나게.
    const result = await this.connections.handleCallback(platform, kind, {
      rawBody: req.rawBody?.toString('utf8') ?? '',
      headers,
    });
    if (!result.ok) {
      throw new AppError('UNAUTHENTICATED', '요청의 서명이 올바르지 않아요.');
    }
    return result.deletion;
  }
}

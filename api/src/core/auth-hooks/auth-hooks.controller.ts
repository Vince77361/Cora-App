import { Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator';
import { SkipRateLimit } from '../common/rate-limit/rate-limit';
import { AuthHooksService } from './auth-hooks.service';

function header(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// Supabase Auth가 부르는 주소라 앱 API 문서와 생성 클라이언트에 넣지 않는다.
// 호출자가 Supabase 서버 몇 대뿐이라 IP·사용자별 요청 수 제한에서 뺀다(서명이 막는다).
// 사용자별 문자 요청 한도는 Supabase가 건다(번호당 60초에 1번, 프로젝트 시간당 30건 — docs/integrations/supabase-auth.md).
@ApiExcludeController()
@SkipRateLimit()
@Controller('auth-hooks')
export class AuthHooksController {
  constructor(private readonly service: AuthHooksService) {}

  // 로그인 없이 열려 있으므로 서명을 통과한 요청만 처리한다. 서명은 파싱된 JSON이 아니라 받은 본문 그대로에 대한 것이다.
  // 성공은 200과 JSON `{}`다: Supabase는 200·202에 application/json과 유효한 JSON 본문을 요구한다.
  @Public()
  @Post('send-sms')
  @HttpCode(200)
  async sendSms(
    @Req() req: RawBodyRequest<Request>,
    @Headers('webhook-id') id?: string | string[],
    @Headers('webhook-timestamp') timestamp?: string | string[],
    @Headers('webhook-signature') signature?: string | string[],
  ): Promise<Record<string, never>> {
    // 헤더나 본문이 없으면 빈 문자열로 넘긴다: 서명 검증이 죽지 않고 거절(401)로 끝나게.
    await this.service.handleSendSms({
      rawBody: req.rawBody?.toString('utf8') ?? '',
      id: header(id),
      timestamp: header(timestamp),
      signature: header(signature),
    });
    return {};
  }
}

import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../core/auth/public.decorator';
import { SkipRateLimit } from '../../core/common/rate-limit/rate-limit';
import { TrackingLinksService } from './tracking-links.service';

// 알 수 없는 링크에 보여 주는 안내. 요청 값이 들어가지 않는 고정 문서다.
const UNKNOWN_PAGE = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Cora</title>
</head>
<body>
<p>링크를 찾지 못했어요.</p>
</body>
</html>`;

// 블로그 독자가 누르는 주소(앱 API가 아니라 문서·생성 클라이언트에 넣지 않는다). 로그인이 없다.
// 요청 수 제한 가드는 건너뛴다: 한도에 걸려도 독자는 가게로 가야 하므로, 서비스가 IP당 분당 60회를 넘으면 세지 않고 보내기만 한다.
// IP당 분당 600회(모든 요청)를 넘으면 DB를 읽기 전에 429로 막는다. 행선지는 DB에 고정된 값뿐이다(요청 값으로 만들지 않는다).
@ApiExcludeController()
@Controller('t')
export class TrackingLinksController {
  constructor(private readonly trackingLinks: TrackingLinksService) {}

  @Public()
  @SkipRateLimit()
  @Get(':code')
  async open(
    @Param('code') code: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    // 매번 서버를 거쳐야 센다. 중간에서 302를 붙들지 않게 한다.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    const userAgent = req.headers['user-agent'];
    const result = await this.trackingLinks.visit(code, {
      method: req.method,
      // 프록시 뒤의 값 신뢰 여부는 앱 설정(trust proxy = TRUST_PROXY_HOPS)이 정한 req.ip를 그대로 쓴다.
      ip: req.ip ?? '',
      userAgent: typeof userAgent === 'string' ? userAgent : null,
    });
    if (result.kind === 'REDIRECT') {
      res.redirect(302, result.url);
      return;
    }
    if (result.kind === 'LIMITED') {
      // DB를 읽지 않아 행선지를 모른다. 사람 손으로는 닿기 어려운 횟수라 429로 답한다.
      res.setHeader('Retry-After', '60');
      res
        .status(429)
        .type('text/plain')
        .send('요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.');
      return;
    }
    res.status(200).type('html').send(UNKNOWN_PAGE);
  }
}

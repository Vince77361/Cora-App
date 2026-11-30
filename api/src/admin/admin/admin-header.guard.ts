import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';

export const ADMIN_HEADER = 'x-cora-admin';
export const CROSS_SITE_MESSAGE = '허용되지 않은 요청이에요.';

// 로그인 전 POST(로그인·처음 설정)에 X-Cora-Admin: 1을 요구한다. 다른 사이트는 이 헤더를 붙이려면
// 사전 요청(CORS)을 거쳐야 하는데 이 서버는 CORS를 열지 않으므로, 남의 브라우저를 공격자 계정으로
// 로그인시키거나(로그인 CSRF) 쿠키를 심는 요청이 막힌다. 로그인 전이라 누구인지 모르므로 userId 없이 남긴다.
// Origin 비교는 세션이 있는 경로(AdminSessionGuard)에서만 한다.
@Injectable()
export class AdminHeaderGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.headers[ADMIN_HEADER] === '1') return true;
    securityLog('ADMIN_DENIED', { result: 'DENIED', reason: 'CSRF' });
    throw new AppError('FORBIDDEN', CROSS_SITE_MESSAGE);
  }
}

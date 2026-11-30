import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import { ADMIN_HEADER, CROSS_SITE_MESSAGE } from './admin-header.guard';
import { readCookie, SESSION_COOKIE_NAME } from './cookies';
import {
  AdminOperator,
  LiveSession,
  OperatorAuthService,
} from './operator-auth.service';

export type { AdminOperator } from './operator-auth.service';

// 세션 가드를 지난 요청. 뒤 컨트롤러는 @CurrentOperator()로 운영자를 받는다(req를 직접 읽지 않는다).
export interface AdminRequest extends Request {
  operator?: AdminOperator;
  adminSession?: LiveSession;
}

export { ADMIN_HEADER, CROSS_SITE_MESSAGE } from './admin-header.guard';
export const SESSION_REQUIRED_MESSAGE = '로그인이 필요해요.';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// 상태를 바꾸는 요청(설계 3.5): 사용자 정의 헤더 X-Cora-Admin: 1(다른 출처는 사전 요청 없이 못 붙이고 이 서버는 CORS를 열지 않는다)과
// 서버 자신의 출처와 같은 Origin을 둘 다 요구한다. Origin이 없으면 막는다(브라우저는 POST·DELETE에 Origin을 붙인다).
// 서버 출처는 요청의 Host와 프로토콜(trust proxy 뒤면 X-Forwarded-Proto)로 만든다.
export function isSameOriginAdminRequest(req: Request): boolean {
  if (req.headers[ADMIN_HEADER] !== '1') return false;
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin !== 'string' || typeof host !== 'string') return false;
  return origin.toLowerCase() === `${req.protocol}://${host}`.toLowerCase();
}

// 쿠키 → 토큰 해시 → 세션(끝남·유휴 30분·절대 8시간·계정 끔) → 출처 확인 → 마지막 사용 시각 갱신 순서로 본다.
// 출처가 틀린 요청은 세션 시각을 늘리지 않는다. 앱 사용자 토큰(Authorization)은 보지 않는다(경계가 다르다).
@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(private readonly auth: OperatorAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const token = readCookie(req.headers.cookie, SESSION_COOKIE_NAME);
    const session =
      token === null ? null : await this.auth.findLiveSession(token);
    if (session === null) throw this.noSession();

    if (!SAFE_METHODS.has(req.method) && !isSameOriginAdminRequest(req)) {
      securityLog('ADMIN_DENIED', {
        userId: session.operator.id,
        result: 'DENIED',
        reason: 'CSRF',
      });
      throw new AppError('FORBIDDEN', CROSS_SITE_MESSAGE);
    }

    // 확인과 갱신 사이에 로그아웃·끄기가 끼면 갱신이 실패한다. 그 요청도 통과시키지 않는다.
    if (!(await this.auth.touch(session.sessionId))) {
      throw this.noSession(session.operator.id);
    }
    req.operator = session.operator;
    req.adminSession = session;
    return true;
  }

  private noSession(operatorId?: string): AppError {
    securityLog('ADMIN_DENIED', {
      userId: operatorId,
      result: 'DENIED',
      reason: 'SESSION',
    });
    return new AppError('UNAUTHENTICATED', SESSION_REQUIRED_MESSAGE);
  }
}

// 세션 가드를 지난 핸들러에서 운영자를 꺼낸다. 가드 없이 쓰면 프로그래밍 실수라 500으로 끝난다(열어 주지 않는다).
export const CurrentOperator = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminOperator => {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    if (!req.operator) {
      throw new Error('AdminSessionGuard가 없는 핸들러에서 운영자를 읽었어요.');
    }
    return req.operator;
  },
);

// 로그아웃처럼 세션 행 자체가 필요한 핸들러용.
export const CurrentAdminSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): LiveSession => {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    if (!req.adminSession) {
      throw new Error('AdminSessionGuard가 없는 핸들러에서 세션을 읽었어요.');
    }
    return req.adminSession;
  },
);

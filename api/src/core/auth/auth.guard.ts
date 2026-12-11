import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../common/errors/app-error';
import { securityLog } from '../common/logging/security-log';
import { AuthedRequest } from './current-user.decorator';
import { DeletedUserGate } from './deleted-user.gate';
import { IS_PUBLIC_KEY } from './public.decorator';
import { SuspendedUserGate } from './suspended-user.gate';
import {
  AuthFailReason,
  TokenRejectedError,
  TokenVerifier,
} from './token-verifier';

const BEARER = /^Bearer ([^\s]+)$/;

// 이용이 정지된 사용자에게도 열어 두는 길(메서드 + 라우트 패턴. 동의 가드와 같은 방식으로 Express가 맞춘 패턴으로 비교한다).
//  - DELETE /devices/:token(경로 변수 이름은 비교하지 않는다): 로그아웃할 때 푸시 기기 등록을 풀어, 로그아웃한 기기에 알림이 가지 않게 한다.
//  - DELETE /me: 회원 탈퇴는 이용자의 권리라 정지돼도 막지 않는다. 보관 중인 돈이 있는 협업이 있으면 탈퇴 쪽 규칙이 그대로 막는다(공통 모델 20장).
// GET /me는 열지 않는다: 정지된 사용자는 어느 길에서든 같은 403을 받고, 앱은 그 403으로 안내 화면을 띄운다.
const OPEN_WHILE_SUSPENDED: ReadonlyArray<{ method: string; route: string }> = [
  { method: 'DELETE', route: '/devices/:' },
  { method: 'DELETE', route: '/me' },
];

// 라우트 끝의 /는 같은 길로 보고, 경로 변수 이름(:token, :id)은 ':'로만 비교한다.
function routePattern(request: AuthedRequest): string | null {
  const route = (request.route as { path?: unknown } | undefined)?.path;
  if (typeof route !== 'string') return null;
  const trimmed = route.length > 1 ? route.replace(/\/+$/, '') : route;
  return trimmed.replace(/:[A-Za-z_]\w*/g, ':');
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly deletedUsers: DeletedUserGate,
    private readonly suspendedUsers: SuspendedUserGate,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const match = BEARER.exec(request.headers.authorization ?? '');
    if (!match) {
      this.logFailure('MISSING');
      throw new AppError('UNAUTHENTICATED', '로그인이 필요해요.');
    }
    let userId: string;
    try {
      // 만료 시각은 HTTP 요청에서 쓰지 않으므로 사용자 ID만 요청에 싣는다.
      ({ userId } = await this.verifier.verify(match[1]));
    } catch (e) {
      // 키 묶음 장애(INTERNAL)는 검증기가 AUTH_INFRA_FAILED로 따로 남긴다. 여기서는 401만 다룬다.
      if (e instanceof AppError && e.code === 'UNAUTHENTICATED') {
        this.logFailure(e instanceof TokenRejectedError ? e.reason : 'INVALID');
      }
      throw e;
    }
    // 탈퇴한 사용자의 토큰은 아직 유효해도(인증 계정을 지우기 전이거나 토큰 만료 전) 거절한다.
    // 응답은 다른 401과 같다: 탈퇴 여부를 토큰 소지자 말고는 알 수 없게 한다.
    if (await this.deletedUsers.isDeleted(userId)) {
      this.logFailure('DELETED_USER', userId);
      throw new AppError('UNAUTHENTICATED', '로그인이 필요해요.');
    }
    // 운영자가 이용을 정지한 사용자는 열어 둔 길 말고는 모두 403이다. 탈퇴와 달리 정지는 사용자에게 알려야 앱이 안내 화면을 띄울 수 있어서
    // 401이 아니라 403(ACCOUNT_SUSPENDED)이다(401이면 앱이 로그아웃을 반복한다). 돈·협업 자체는 건드리지 않고 이 사용자의 요청만 막는다.
    if (await this.suspendedUsers.isSuspended(userId)) {
      const route = routePattern(request);
      const open =
        route !== null &&
        OPEN_WHILE_SUSPENDED.some(
          (o) => o.method === request.method && o.route === route,
        );
      if (!open) {
        securityLog('FORBIDDEN', {
          userId,
          result: 'DENIED',
          reason: 'ACCOUNT_SUSPENDED',
        });
        throw new AppError('FORBIDDEN', '이용이 정지된 계정이에요.', {
          reason: 'ACCOUNT_SUSPENDED',
        });
      }
    }
    request.user = { userId };
    return true;
  }

  // 토큰 원문이나 오류 메시지는 넣지 않고 분류만 남긴다. 사용자를 아는 사유(탈퇴)만 사용자 ID를 함께 남긴다.
  private logFailure(reason: AuthFailReason, userId?: string): void {
    securityLog('AUTH_FAILED', { userId, result: 'DENIED', reason });
  }
}

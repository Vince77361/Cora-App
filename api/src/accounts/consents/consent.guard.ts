import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import { AuthedRequest } from '../../core/auth/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../core/auth/public.decorator';
import { ConsentsService } from './consents.service';

// 동의 전에도 열어 두는 길(메서드 + 라우트 패턴). 요청 주소 문자열이 아니라 Express가 맞춘 라우트 패턴으로 비교한다
// (인코딩·점 구간으로 다른 길이 이 목록에 들어맞게 만들 수 없다).
//  - GET /me: 앱이 동의 필요 여부(consentRequired)를 읽는다.
//  - POST /me/consents: 동의를 기록한다.
//  - GET /config: 앱이 현재 약관 버전을 읽는다(@Public이라 이 가드가 보기 전에 열려 있다. 목록은 뜻을 분명히 하려고 적는다).
//  - DELETE /devices/:token(경로 변수 이름은 비교하지 않는다): 동의 없이 로그아웃할 때 푸시 기기 등록을 푼다(Task 15가 만든다).
//  - DELETE /me: 동의하지 않고 탈퇴할 수 있어야 한다(Task 25가 만든다).
// 역할 고르기(PATCH /me/role)는 열지 않는다: A안은 동의가 역할 선택보다 먼저다.
const OPEN_BEFORE_CONSENT: ReadonlyArray<{ method: string; route: string }> = [
  { method: 'GET', route: '/me' },
  { method: 'POST', route: '/me/consents' },
  { method: 'GET', route: '/config' },
  { method: 'DELETE', route: '/devices/:' },
  { method: 'DELETE', route: '/me' },
];

// 라우트 끝의 /는 같은 길로 본다(Express의 기본 동작과 같다).
function routePattern(request: Request): string | null {
  const route = (request.route as { path?: unknown } | undefined)?.path;
  if (typeof route !== 'string') return null;
  const trimmed = route.length > 1 ? route.replace(/\/+$/, '') : route;
  // 경로 변수 이름(:token, :id)은 라우트를 만든 쪽이 정하므로 이름 없이 ':'로만 비교한다.
  return trimmed.replace(/:[A-Za-z_]\w*/g, ':');
}

// 인증 가드 다음에 도는 전역 가드. 현재 버전에 동의하지 않은 사용자는 위 목록 밖의 모든 길에서 403 CONSENT_REQUIRED를 받는다.
// 옛 앱 버전도 동의 화면을 건너뛰고 기능을 쓰지 못하게 서버가 막는 것이 목적이다.
@Injectable()
export class ConsentGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly consents: ConsentsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    // 인증 가드보다 먼저 돌면 사용자를 모른다. 조용히 통과시키지 않고 멈춰 순서 오류를 바로 드러낸다.
    if (!request.user) {
      throw new Error('ConsentGuard가 AuthGuard보다 먼저 실행됐어요.');
    }
    const route = routePattern(request);
    if (
      route !== null &&
      OPEN_BEFORE_CONSENT.some(
        (open) => open.method === request.method && open.route === route,
      )
    ) {
      return true;
    }
    if (await this.consents.isSatisfied(request.user.userId)) return true;

    securityLog('FORBIDDEN', {
      userId: request.user.userId,
      result: 'DENIED',
      reason: 'CONSENT_REQUIRED',
    });
    throw new AppError('FORBIDDEN', '약관에 동의해 주세요.', {
      reason: 'CONSENT_REQUIRED',
    });
  }
}

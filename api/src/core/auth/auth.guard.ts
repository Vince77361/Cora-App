import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../common/errors/app-error';
import { securityLog } from '../common/logging/security-log';
import { AuthedRequest } from './current-user.decorator';
import { DeletedUserGate } from './deleted-user.gate';
import { IS_PUBLIC_KEY } from './public.decorator';
import {
  AuthFailReason,
  TokenRejectedError,
  TokenVerifier,
} from './token-verifier';

const BEARER = /^Bearer ([^\s]+)$/;

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly deletedUsers: DeletedUserGate,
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
    request.user = { userId };
    return true;
  }

  // 토큰 원문이나 오류 메시지는 넣지 않고 분류만 남긴다. 사용자를 아는 사유(탈퇴)만 사용자 ID를 함께 남긴다.
  private logFailure(reason: AuthFailReason, userId?: string): void {
    securityLog('AUTH_FAILED', { userId, result: 'DENIED', reason });
  }
}

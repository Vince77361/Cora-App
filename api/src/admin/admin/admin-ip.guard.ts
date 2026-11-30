import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { securityLog } from '../../core/common/logging/security-log';
import type { AllowedIps } from './admin-ip';
import { isAllowed } from './admin-ip';

// AdminModule.register가 시작할 때 한 번 해석한 허용 목록. 형식이 틀리면 그때 시작이 거부된다.
export const ADMIN_ALLOWED_IPS = Symbol('ADMIN_ALLOWED_IPS');

// 허용 목록 밖의 요청에는 관리자 경로가 있다는 것도 드러내지 않는다(설계 3.6).
// 그래서 403이 아니라 Nest가 없는 경로에 내는 것과 같은 404("Cannot GET /경로")로 답한다.
// 요청 IP는 setupApp의 trust proxy(TRUST_PROXY_HOPS)가 정한 req.ip다.
@Injectable()
export class AdminIpGuard implements CanActivate {
  constructor(
    @Inject(ADMIN_ALLOWED_IPS) private readonly allowed: AllowedIps,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (isAllowed(this.allowed, req.ip ?? '')) {
      // 운영자 응답(뒤 가드의 401·403 포함)이 캐시에 남지 않게 한다(설계 3.6). 허용 목록을 통과한 뒤에만 붙인다:
      // 목록 밖의 404에 붙으면 없는 경로의 404와 달라져 관리자 웹이 켜졌다는 것이 드러난다.
      // (IP당 요청 수 제한은 전역 가드라 이 가드보다 먼저 돈다. 목록 밖에서도 한도를 넘으면 429가 나는 것은 알려진 차이다.)
      context
        .switchToHttp()
        .getResponse<Response>()
        .setHeader('Cache-Control', 'no-store');
      return true;
    }
    securityLog('ADMIN_DENIED', { result: 'DENIED', reason: 'IP' });
    throw new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`);
  }
}

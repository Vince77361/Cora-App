import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { securityLog } from '../common/logging/security-log';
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
    if (isAllowed(this.allowed, req.ip ?? '')) return true;
    securityLog('ADMIN_DENIED', { result: 'DENIED', reason: 'IP' });
    throw new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`);
  }
}

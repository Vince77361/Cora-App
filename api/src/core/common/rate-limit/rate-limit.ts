import { ExecutionContext, Injectable } from '@nestjs/common';
import {
  SkipThrottle,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
} from '@nestjs/throttler';
import { securityLog } from '../logging/security-log';

export const RATE_LIMIT_IP = 'ip';
export const RATE_LIMIT_USER = 'user';

// 두 겹 모두 건너뛴다. 상태 확인(/health)과 PG 통지처럼 호출자가 사용자가 아니고, 제한에 걸리면 안 되는 경로에만 쓴다.
export const SkipRateLimit = () =>
  SkipThrottle({ [RATE_LIMIT_IP]: true, [RATE_LIMIT_USER]: true });

const LOG_SUPPRESS_MS = 60_000;
const LOG_MAX_PER_WINDOW = 60;
const LOG_MAX_TRACKED_KEYS = 10_000;

// 429 보안 로그가 공격 때 로그를 가득 채우지 않게 하는 문지기. 같은 제한 키(이름 + 사용자 ID 또는 IP)는 한 분에 한 줄,
// 한 가드 전체로도 한 분에 60줄까지만 통과시킨다. 나머지는 429 응답만 나가고 로그는 남기지 않는다(Sentry·응답은 영향 없음).
// 키는 메모리에만 두고 로그에는 싣지 않는다. 서버를 여러 대로 늘리면 대수만큼 줄이 늘 수 있다(허용).
export class RateLimitLogGate {
  private readonly until = new Map<string, number>();
  private windowStart = 0;
  private windowCount = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  shouldLog(key: string): boolean {
    const t = this.now();
    const quiet = this.until.get(key);
    if (quiet !== undefined && quiet > t) return false;
    if (t - this.windowStart >= LOG_SUPPRESS_MS) {
      this.windowStart = t;
      this.windowCount = 0;
    }
    if (this.windowCount >= LOG_MAX_PER_WINDOW) return false;
    this.windowCount += 1;
    if (this.until.size >= LOG_MAX_TRACKED_KEYS) this.prune(t);
    this.until.set(key, t + LOG_SUPPRESS_MS);
    return true;
  }

  // 지난 키를 지운다. 그래도 가득 차 있으면(공격으로 키가 폭증) 전부 비워 메모리가 무한히 늘지 않게 한다.
  private prune(t: number): void {
    for (const [key, quiet] of this.until) {
      if (quiet <= t) this.until.delete(key);
    }
    if (this.until.size >= LOG_MAX_TRACKED_KEYS) this.until.clear();
  }
}

// 로그에 싣는 경로는 경로 틀(`GET /stores/:id`)만이다. 실제 경로에는 토큰·ID가 실릴 수 있다. 틀을 모르면 경로 없이 메서드만 남긴다.
function routeTarget(context: ExecutionContext): string {
  const req = context.switchToHttp().getRequest<{
    method?: string;
    route?: { path?: unknown };
  }>();
  const path = req.route?.path;
  return `${req.method ?? '?'} ${typeof path === 'string' ? path : '-'}`;
}

// ThrottlerGuard는 설정된 제한을 한 가드에서 모두 센다. 우리는 IP는 인증 전에, 사용자는 인증 뒤에 세야 해서
// 가드를 둘로 나누고 각자 자기 이름의 제한만 남긴다.
abstract class NamedRateLimitGuard extends ThrottlerGuard {
  protected abstract readonly limitName: string;
  private readonly logGate = new RateLimitLogGate();

  async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = this.throttlers.filter((t) => t.name === this.limitName);
  }

  // 한도를 넘겨 429가 나가는 곳. 보안 로그 한 줄을 남기고 원래대로 던진다.
  // 사용자 ID와 IP는 싣지 않는다(omitIp): 누가 막혔는지는 요청 ID로 응답과 이어 보면 되고, 어느 제한이 어느 경로에서 걸렸는지가 필요한 정보다.
  protected async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    try {
      if (this.logGate.shouldLog(detail.key)) {
        securityLog('RATE_LIMITED', {
          target: routeTarget(context),
          reason: this.limitName,
          result: 'DENIED',
          omitIp: true,
        });
      }
    } catch {
      // 로그가 429 응답을 막으면 안 된다.
    }
    return super.throwThrottlingException(context, detail);
  }
}

@Injectable()
export class IpRateLimitGuard extends NamedRateLimitGuard {
  protected readonly limitName = RATE_LIMIT_IP;
}

@Injectable()
export class UserRateLimitGuard extends NamedRateLimitGuard {
  protected readonly limitName = RATE_LIMIT_USER;
}

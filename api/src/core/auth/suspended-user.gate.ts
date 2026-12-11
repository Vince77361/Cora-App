import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock';
import { SuspendedUsersRepository } from './suspended-users.repository';

// 답을 기억하는 시간. 정지·해제를 다른 서버(또는 명령줄 yarn ops)가 했으면 이 시간만큼 늦게 알게 된다.
// 정지가 최대 5초 늦게 걸리는 것은 괜찮지만, 해제가 영영 안 알려지면 안 되므로 "정지됨"도 같은 짧은 시간만 기억한다.
const LIVE_TTL_MS = 5_000;
const MAX_ENTRIES = 20_000;

interface Known {
  suspended: boolean;
  until: number;
}

// 인증을 통과한 모든 요청과 실시간 연결이 지나는 곳이라 요청마다 DB를 읽지 않게 짧게 기억한다(탈퇴 게이트와 같은 방식).
// 탈퇴 게이트(DeletedUserGate)와 따로 둔 까닭: 그쪽은 탈퇴 정리·실시간 시험이 저장소 모양에 기대고 있어 건드리지 않는다.
@Injectable()
export class SuspendedUserGate {
  private readonly known = new Map<string, Known>();

  constructor(
    private readonly repository: SuspendedUsersRepository,
    private readonly clock: Clock,
  ) {}

  // 정지·해제가 커밋된 직후 같은 프로세스에서 부른다: 기억해 둔 답을 버려 다음 요청이 DB에서 바로 읽게 한다.
  // 다른 서버 프로세스는 기억이 끝나는 최대 5초 뒤에 알게 된다.
  forget(userId: string): void {
    this.known.delete(userId);
  }

  async isSuspended(userId: string): Promise<boolean> {
    const now = this.clock.now().getTime();
    const hit = this.known.get(userId);
    if (hit !== undefined && hit.until > now) return hit.suspended;
    const suspended = await this.repository.isSuspended(userId);
    this.known.delete(userId);
    this.known.set(userId, { suspended, until: now + LIVE_TTL_MS });
    if (this.known.size > MAX_ENTRIES) {
      const oldest = this.known.keys().next();
      if (!oldest.done) this.known.delete(oldest.value);
    }
    return suspended;
  }
}

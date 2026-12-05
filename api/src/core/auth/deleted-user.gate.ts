import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock';
import { DeletedUsersRepository } from './deleted-users.repository';

// 탈퇴 사실을 알아도 되는 시간. 이 안에서는 "탈퇴하지 않음"을 DB에 다시 묻지 않는다.
// 같은 서버 프로세스에서 탈퇴한 사용자는 markDeleted가 즉시 막고, 다른 서버에서 탈퇴한 경우에만 이 시간만큼 늦게 막힌다.
const LIVE_TTL_MS = 5_000;
const MAX_ENTRIES = 20_000;

// 인증을 통과한 모든 요청과 실시간 연결이 지나는 곳이라 요청마다 DB를 읽지 않게 짧게 기억한다.
// 탈퇴한 사용자는 영영 탈퇴한 것이라 기억을 만료시키지 않고(상한만 둔다. 빠져도 한 번 더 조회할 뿐이다),
// 탈퇴하지 않았다는 답만 짧은 시간 기억한다.
@Injectable()
export class DeletedUserGate {
  private readonly deleted = new Set<string>();
  private readonly live = new Map<string, number>();

  constructor(
    private readonly repository: DeletedUsersRepository,
    private readonly clock: Clock,
  ) {}

  async isDeleted(userId: string): Promise<boolean> {
    if (this.deleted.has(userId)) return true;
    const now = this.clock.now().getTime();
    const until = this.live.get(userId);
    if (until !== undefined && until > now) return false;
    const isDeleted = await this.repository.isDeleted(userId);
    if (isDeleted) {
      this.rememberDeleted(userId);
      return true;
    }
    // 조회하는 사이 같은 프로세스에서 탈퇴가 끝났을 수 있다. 기억하기 직전에 한 번 더 확인해
    // 탈퇴 뒤에 "탈퇴하지 않음"이 새로 기억되지 않게 한다(await 없이 바로 쓰므로 틈이 없다).
    if (this.deleted.has(userId)) return true;
    this.live.delete(userId);
    this.live.set(userId, now + LIVE_TTL_MS);
    if (this.live.size > MAX_ENTRIES) {
      const oldest = this.live.keys().next();
      if (!oldest.done) this.live.delete(oldest.value);
    }
    return false;
  }

  // 탈퇴가 커밋된 직후 같은 프로세스에서 부른다: 기억해 둔 "탈퇴하지 않음"을 버리고 바로 막는다.
  markDeleted(userId: string): void {
    this.live.delete(userId);
    this.rememberDeleted(userId);
  }

  // 접수를 되돌렸을 때(막는 사유가 뒤늦게 나온 경우) 기억을 지운다. 작업이 시작되기 전에만 쓴다.
  unmarkDeleted(userId: string): void {
    this.deleted.delete(userId);
    this.live.delete(userId);
  }

  private rememberDeleted(userId: string): void {
    this.deleted.add(userId);
    if (this.deleted.size > MAX_ENTRIES) {
      const oldest = this.deleted.values().next();
      if (!oldest.done) this.deleted.delete(oldest.value);
    }
  }
}

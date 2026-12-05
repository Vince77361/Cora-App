import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock';
import { DeletedUsersRepository } from './deleted-users.repository';

// 답(탈퇴함·탈퇴하지 않음)을 기억하는 시간. 같은 서버 프로세스에서 탈퇴한 사용자는 markDeleted가 즉시 막고,
// 다른 서버에서 바뀐 사실은 이 시간만큼 늦게 알게 된다.
const LIVE_TTL_MS = 5_000;
const MAX_ENTRIES = 20_000;

interface Known {
  deleted: boolean;
  until: number;
}

// 인증을 통과한 모든 요청과 실시간 연결이 지나는 곳이라 요청마다 DB를 읽지 않게 짧게 기억한다.
// "탈퇴함"도 같은 짧은 시간만 기억한다. 영영 기억하면 접수를 되돌린 경우(막는 사유가 뒤늦게 나와 deleted_at을 되돌린 경우)에
// 접수와 되돌림 사이에 그 사용자의 요청이 DB에서 "탈퇴함"을 읽은 프로세스는 되돌린 뒤에도 계속 401을 주고, 재시작해야 풀린다.
// 탈퇴한 사용자의 요청은 어차피 거절되는 드문 경우라 5초마다 기본키 조회 한 번이면 충분하다.
@Injectable()
export class DeletedUserGate {
  private readonly known = new Map<string, Known>();

  constructor(
    private readonly repository: DeletedUsersRepository,
    private readonly clock: Clock,
  ) {}

  async isDeleted(userId: string): Promise<boolean> {
    const now = this.clock.now().getTime();
    const hit = this.known.get(userId);
    if (hit !== undefined && hit.until > now) return hit.deleted;
    const isDeleted = await this.repository.isDeleted(userId);
    // 조회하는 사이 같은 프로세스에서 탈퇴가 접수됐을 수 있다(markDeleted). 그 답이 더 새로우니 덮어쓰지 않는다
    // (await 없이 바로 쓰므로 확인과 기억 사이에 틈이 없다).
    const latest = this.known.get(userId);
    if (latest !== hit && latest?.deleted && latest.until > now) return true;
    this.remember(userId, isDeleted, now);
    return isDeleted;
  }

  // 탈퇴가 커밋된 직후 같은 프로세스에서 부른다: 기억해 둔 "탈퇴하지 않음"을 버리고 바로 막는다.
  markDeleted(userId: string): void {
    this.remember(userId, true, this.clock.now().getTime());
  }

  // 접수를 되돌렸을 때(막는 사유가 뒤늦게 나온 경우) 기억을 지운다. 작업이 시작되기 전에만 쓴다.
  unmarkDeleted(userId: string): void {
    this.known.delete(userId);
  }

  private remember(userId: string, deleted: boolean, now: number): void {
    this.known.delete(userId);
    this.known.set(userId, { deleted, until: now + LIVE_TTL_MS });
    if (this.known.size > MAX_ENTRIES) {
      const oldest = this.known.keys().next();
      if (!oldest.done) this.known.delete(oldest.value);
    }
  }
}

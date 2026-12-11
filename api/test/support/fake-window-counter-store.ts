import { WindowCounterStore } from '../../src/core/redis/window-counter-store';

// Redis 없이 같은 규칙(창 안 개수, 가득 차면 안 셈, 가장 늦은 1건 되돌리기)을 메모리로 흉내 낸다.
// 시각은 부르는 쪽이 넘기므로 FakeClock을 움직이면 창이 따라간다.
export class FakeWindowCounterStore extends WindowCounterStore {
  private readonly entries = new Map<string, number[]>();
  // 저장소에 닿지 못하는 상황(Redis 중단 등)을 만든다.
  fail = false;

  tryAcquire(
    key: string,
    nowMs: number,
    limit: number,
    windowMs: number,
  ): Promise<boolean> {
    if (this.fail) return Promise.reject(new Error('redis down'));
    const recent = (this.entries.get(key) ?? []).filter(
      (t) => t > nowMs - windowMs,
    );
    if (recent.length >= limit) {
      this.entries.set(key, recent);
      return Promise.resolve(false);
    }
    recent.push(nowMs);
    this.entries.set(key, recent);
    return Promise.resolve(true);
  }

  release(key: string): Promise<void> {
    if (this.fail) return Promise.reject(new Error('redis down'));
    const list = this.entries.get(key);
    list?.pop();
    if (list?.length === 0) this.entries.delete(key);
    return Promise.resolve();
  }

  // 시험이 기록 수를 볼 때 쓴다.
  count(key: string): number {
    return this.entries.get(key)?.length ?? 0;
  }
}

import { Clock } from '../../core/common/clock';

// 키(사용자)마다 최근 windowMs 안의 호출 시각을 세는 슬라이딩 창 한도.
// 기존 요청 수 제한(throttler)은 한 사용자의 모든 경로 요청을 합쳐 세서 경로별 한도를 따로 둘 수 없으므로,
// 네이버를 부르는 경로만 이 한도로 센다. 서버 메모리라 서버를 여러 대로 늘리면 대수만큼 한도가 늘어난다(기존 제한과 같은 한계).
export class SlidingWindowLimit {
  private readonly hits = new Map<string, number[]>();
  private lastSweep = 0;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly clock: Clock,
  ) {}

  // 한 번 쓸 수 있으면 세고 true. 한도에 닿았으면 세지 않고 false.
  tryTake(key: string): boolean {
    const now = this.clock.now().getTime();
    this.sweep(now);
    const from = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > from);
    if (recent.length >= this.limit) return false;
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  // 현재 기억하고 있는 키의 수(시험용). 다시 오지 않는 사용자가 메모리에 쌓이지 않는지 본다.
  size(): number {
    return this.hits.size;
  }

  // 모든 키를 훑는 정리는 창 하나가 지날 때마다 한 번만 한다(요청마다 훑지 않으려는 것).
  private sweep(now: number): void {
    if (now - this.lastSweep < this.windowMs) return;
    this.lastSweep = now;
    const from = now - this.windowMs;
    for (const [key, times] of this.hits) {
      if (times.every((t) => t <= from)) this.hits.delete(key);
    }
  }
}

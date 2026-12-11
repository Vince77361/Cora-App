import { Injectable } from '@nestjs/common';
import { Clock } from '../../core/common/clock';
import { BlogFeed } from '../../core/integrations/blog-feed/blog-feed.port';

// 설계 5-2.5의 한도. 크리에이터 한 사람이 10분에 RSS 읽기(목록·본인 확인 합쳐) 5번, 가져오기 3번.
export const RSS_READ_LIMIT = 5;
export const IMPORT_LIMIT = 3;
export const LIMIT_WINDOW_MS = 10 * 60 * 1000;
// 같은 블로그 아이디의 목록을 10분 동안 다시 읽지 않는다(가져오기도 이 목록으로 검사한다).
export const FEED_CACHE_MS = 10 * 60 * 1000;

// 사용자별 최근 시각 목록으로 세는 창 카운터. 확인과 기록을 한 번에 해야 동시에 들어온 요청이 한도를 넘지 못한다.
class WindowCounter {
  private readonly hits = new Map<string, number[]>();
  private lastSweepAt = 0;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  tryAcquire(key: string, now: number): boolean {
    this.sweep(now);
    const recent = this.recent(key, now);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  private recent(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    return (this.hits.get(key) ?? []).filter((t) => t > cutoff);
  }

  // 한 번 쓰고 오지 않는 사용자의 기록이 쌓이지 않도록 창이 한 번 지날 때마다 전체를 훑는다.
  private sweep(now: number): void {
    if (now - this.lastSweepAt < this.windowMs) return;
    this.lastSweepAt = now;
    for (const key of [...this.hits.keys()]) {
      const recent = this.recent(key, now);
      if (recent.length === 0) this.hits.delete(key);
      else this.hits.set(key, recent);
    }
  }
}

// 블로그 가져오기의 사용자별 횟수 제한과 블로그별 목록 캐시.
// 서버 메모리에 둔다: 서버가 지금 한 대라서 맞고, 재시작하면 비워지며 서버를 여러 대로 늘리면 대수만큼 한도가 늘어난다
// (장소 검색 하루 예산과 같은 한계 — 출시 전에 Redis 기반으로 옮길 때 함께 옮긴다. 업로드 주소 제한은 이미 Redis로 옮겼다: core/redis의 WindowCounterStore).
@Injectable()
export class BlogImportLimits {
  private readonly rssReads = new WindowCounter(
    RSS_READ_LIMIT,
    LIMIT_WINDOW_MS,
  );
  private readonly imports = new WindowCounter(IMPORT_LIMIT, LIMIT_WINDOW_MS);
  private readonly feeds = new Map<string, { feed: BlogFeed; until: number }>();

  constructor(private readonly clock: Clock) {}

  // 실제로 RSS를 읽기 직전에 부른다(캐시에서 준 목록은 세지 않는다). 실패한 읽기도 네이버에는 요청이라 센다.
  tryRssRead(userId: string): boolean {
    return this.rssReads.tryAcquire(userId, this.now());
  }

  // 사진을 받기 시작하기 직전에 부른다(검사에서 거절된 요청은 세지 않는다).
  tryImport(userId: string): boolean {
    return this.imports.tryAcquire(userId, this.now());
  }

  cachedFeed(blogId: string): BlogFeed | null {
    const entry = this.feeds.get(blogId);
    if (!entry) return null;
    if (this.now() >= entry.until) {
      this.feeds.delete(blogId);
      return null;
    }
    return entry.feed;
  }

  cacheFeed(blogId: string, feed: BlogFeed): void {
    const now = this.now();
    // 다시 찾지 않는 블로그의 목록이 쌓이지 않게 넣을 때 지난 것을 지운다.
    for (const [key, entry] of this.feeds) {
      if (now >= entry.until) this.feeds.delete(key);
    }
    this.feeds.set(blogId, { feed, until: now + FEED_CACHE_MS });
  }

  private now(): number {
    return this.clock.now().getTime();
  }
}

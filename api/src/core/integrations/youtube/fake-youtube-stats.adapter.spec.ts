import { FakeYoutubeStatsAdapter } from './fake-youtube-stats.adapter';
import { YoutubeVideoNotFoundError } from './youtube-stats.port';

const DAY_MS = 24 * 60 * 60 * 1000;

class MutableClock {
  constructor(private current: Date) {}
  now(): Date {
    return this.current;
  }
  advanceDays(days: number): void {
    this.current = new Date(this.current.getTime() + days * DAY_MS);
  }
}

describe('FakeYoutubeStatsAdapter', () => {
  const start = new Date('2026-12-01T00:00:00.000Z');

  it('makes scenario stats for an unregistered id from the first read', async () => {
    const clock = new MutableClock(start);
    const adapter = new FakeYoutubeStatsAdapter(clock);
    const stats = await adapter.readVideo('abcDEF_ghi1');
    expect(stats.channelId).toBe('UC_fake_abcD');
    expect(stats.views).toBe(1000);
    expect(stats.publishedAt).toEqual(start);
  });

  it('grows by 1000 views for each whole day after the first read', async () => {
    const clock = new MutableClock(start);
    const adapter = new FakeYoutubeStatsAdapter(clock);
    await adapter.readVideo('abcDEF_ghi1');
    clock.advanceDays(2.5);
    expect((await adapter.readVideo('abcDEF_ghi1')).views).toBe(3000);
    // 다른 영상은 자기 첫 읽기 시각부터 센다.
    expect((await adapter.readVideo('zzzzzzzzzzz')).views).toBe(1000);
  });

  it('returns a registered video as is and lets it be removed', async () => {
    const adapter = new FakeYoutubeStatsAdapter(new MutableClock(start));
    const stats = {
      channelId: 'UC_mine',
      views: 42,
      likes: null,
      comments: 3,
      publishedAt: new Date('2026-11-30T00:00:00.000Z'),
    };
    adapter.setVideo('abcDEF_ghi1', stats);
    expect(await adapter.readVideo('abcDEF_ghi1')).toEqual(stats);
    adapter.removeVideo('abcDEF_ghi1');
    await expect(adapter.readVideo('abcDEF_ghi1')).rejects.toBeInstanceOf(
      YoutubeVideoNotFoundError,
    );
  });

  it('keeps a removed id removed instead of making a scenario again', async () => {
    const adapter = new FakeYoutubeStatsAdapter(new MutableClock(start));
    await adapter.readVideo('abcDEF_ghi1');
    adapter.removeVideo('abcDEF_ghi1');
    await expect(adapter.readVideo('abcDEF_ghi1')).rejects.toBeInstanceOf(
      YoutubeVideoNotFoundError,
    );
  });
});

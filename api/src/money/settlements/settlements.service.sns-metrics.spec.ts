import { Collaboration } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { PostMetrics } from '../../core/integrations/platform-metrics';
import { ViewCountUnavailableError } from '../../core/integrations/view-count/view-count.port';
import { JobRunContext } from '../../core/jobs/job-scheduler';
import {
  SnsMetricsService,
  SnsReadFailedError,
  ViewReadOutcome,
} from '../../matching/sns-metrics';
import { NewSnapshot, SettlementsRepository } from './settlements.repository';
import { SettlementsService } from './settlements.service';

const COLLAB = '44444444-4444-4444-8444-444444444444';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const SUBMITTED = new Date('2026-12-01T03:00:00.000Z');
const NOW = new Date('2026-12-03T03:00:00.000Z');
const INSTAGRAM_URL = 'https://www.instagram.com/reel/C8abc123/?views=4320';
const TIKTOK_URL = 'https://www.tiktok.com/@haru/video/7123456789';

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

class FakeRepository extends SettlementsRepository {
  snapshots = new Map<number, { views: number | null }>();
  created: NewSnapshot[] = [];
  failFindFor = new Set<number>();
  constructor() {
    super(null as never);
  }
  findSnapshot(_collaborationId: string, dayIndex: number) {
    if (this.failFindFor.has(dayIndex)) {
      return Promise.reject(new Error('db down'));
    }
    const row = this.snapshots.get(dayIndex);
    return Promise.resolve((row ?? null) as never);
  }
  createSnapshotIfAbsent(row: NewSnapshot) {
    this.created.push(row);
    return Promise.resolve(true);
  }
}

class FakeSnsMetrics extends SnsMetricsService {
  calls: Array<{
    collaboration: unknown;
    ctx: { finalAttempt: boolean };
  }> = [];
  outcome: ViewReadOutcome | Error = { kind: 'UNREADABLE', reason: 'NO_VALUE' };
  constructor() {
    super(
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
    );
  }
  readViews(
    collaboration: never,
    ctx: { finalAttempt: boolean },
  ): Promise<ViewReadOutcome> {
    this.calls.push({ collaboration, ctx });
    if (this.outcome instanceof Error) return Promise.reject(this.outcome);
    return Promise.resolve(this.outcome);
  }
}

class FakeInstagram {
  calls: string[] = [];
  connected = true;
  getConnection(creatorId: string) {
    this.calls.push(creatorId);
    return Promise.resolve(
      this.connected ? { handle: 'moca_daily', followers: 1200 } : null,
    );
  }
}

class FakeViewCount {
  calls: Array<{ url: string; submittedAt: Date }> = [];
  result: number | Error = 4320;
  read(input: { url: string; submittedAt: Date }) {
    this.calls.push(input);
    if (this.result instanceof Error) return Promise.reject(this.result);
    return Promise.resolve(this.result);
  }
}

function metricsOf(over: Partial<PostMetrics> = {}): PostMetrics {
  return {
    views: 12000,
    viewsMetricName: 'view_count',
    likes: 126,
    comments: 12,
    shares: 6,
    observedAt: NOW,
    ...over,
  };
}

function collaboration(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: COLLAB,
    creatorId: CREATOR,
    submittedUrl: TIKTOK_URL,
    submittedAt: SUBMITTED,
    platform: 'TIKTOK',
    postKey: '7123456789',
    ...over,
  } as Collaboration;
}

function build() {
  const repository = new FakeRepository();
  const instagram = new FakeInstagram();
  const viewCount = new FakeViewCount();
  const snsMetrics = new FakeSnsMetrics();
  const service = new SettlementsService(
    repository,
    null as never,
    instagram as never,
    viewCount as never,
    snsMetrics,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    new FixedClock(),
    null as never,
    null as never,
    null as never,
  );
  return { repository, instagram, viewCount, snsMetrics, service };
}

describe('SettlementsService.ensureSnapshot with SNS metrics', () => {
  it('reads through SnsMetricsService for an API platform and stores views and metrics', async () => {
    const { service, snsMetrics, repository, instagram, viewCount } = build();
    snsMetrics.outcome = {
      kind: 'VIEWS',
      views: 12000,
      metrics: metricsOf({ likes: 10 }),
    };
    const target = collaboration();

    await service.ensureSnapshot(target, 2);

    expect(snsMetrics.calls).toEqual([
      { collaboration: target, ctx: { finalAttempt: false } },
    ]);
    expect(instagram.calls).toEqual([]);
    expect(viewCount.calls).toEqual([]);
    expect(repository.created).toEqual([
      {
        collaborationId: COLLAB,
        dayIndex: 2,
        views: 12000,
        takenAt: NOW,
        metrics: {
          v: 1,
          platform: 'TIKTOK',
          viewsMetricName: 'view_count',
          likes: 10,
          comments: 12,
          shares: 6,
          anomalies: ['LOW_ENGAGEMENT'],
        },
      },
    ]);
  });

  it('reads an INSTAGRAM collaboration through SnsMetricsService, not the legacy view count', async () => {
    // 3단계: 인스타그램도 새 길로 옮겨 옛 조회수 길(ViewCountPort)과 거울 연결을 보지 않는다.
    const { service, snsMetrics, repository, instagram, viewCount } = build();
    snsMetrics.outcome = {
      kind: 'VIEWS',
      views: 4321,
      metrics: metricsOf({ views: 4321, viewsMetricName: 'views', likes: 300 }),
    };
    const target = collaboration({
      submittedUrl: INSTAGRAM_URL,
      platform: 'INSTAGRAM',
      postKey: 'C8abc123',
    });

    await service.ensureSnapshot(target, 1);

    expect(snsMetrics.calls).toEqual([
      { collaboration: target, ctx: { finalAttempt: false } },
    ]);
    expect(instagram.calls).toEqual([]);
    expect(viewCount.calls).toEqual([]);
    expect(repository.created[0]).toMatchObject({
      views: 4321,
      metrics: { v: 1, platform: 'INSTAGRAM', viewsMetricName: 'views' },
    });
  });

  it('passes finalAttempt from the job context to the SNS read', async () => {
    const { service, snsMetrics } = build();
    const context: JobRunContext = { finalAttempt: true };

    await service.ensureSnapshot(collaboration(), 1, context);

    expect(snsMetrics.calls[0].ctx).toEqual({ finalAttempt: true });
  });

  it('uses the previous day snapshot views for the daily anomalies', async () => {
    const { service, snsMetrics, repository } = build();
    repository.snapshots.set(1, { views: 20000 });
    snsMetrics.outcome = {
      kind: 'VIEWS',
      views: 15000,
      metrics: metricsOf({ views: 15000, likes: 900 }),
    };

    await service.ensureSnapshot(collaboration(), 2);

    expect(repository.created[0].metrics).toMatchObject({
      anomalies: ['VIEWS_DECREASED'],
    });
  });

  it('still saves the snapshot and compares nothing when the previous day views are null', async () => {
    const { service, snsMetrics, repository } = build();
    repository.snapshots.set(1, { views: null });
    snsMetrics.outcome = {
      kind: 'VIEWS',
      views: 15000,
      metrics: metricsOf({ views: 15000, likes: 900 }),
    };

    await service.ensureSnapshot(collaboration(), 2);

    expect(repository.created).toHaveLength(1);
    expect(repository.created[0]).toMatchObject({
      dayIndex: 2,
      views: 15000,
      metrics: { anomalies: [] },
    });
  });

  it('still saves the snapshot with null metrics when reading the previous day throws', async () => {
    const { service, snsMetrics, repository } = build();
    repository.failFindFor.add(1);
    snsMetrics.outcome = {
      kind: 'VIEWS',
      views: 15000,
      metrics: metricsOf({ views: 15000, likes: 900 }),
    };

    await expect(service.ensureSnapshot(collaboration(), 2)).resolves.toBe(
      undefined,
    );

    expect(repository.created).toHaveLength(1);
    expect(repository.created[0]).toMatchObject({
      dayIndex: 2,
      views: 15000,
      metrics: null,
    });
  });

  it('has no previous views to compare on day zero', async () => {
    const { service, snsMetrics, repository } = build();
    snsMetrics.outcome = {
      kind: 'VIEWS',
      views: 9000,
      metrics: metricsOf({ views: 9000, likes: 900 }),
    };

    await service.ensureSnapshot(collaboration(), 0);

    expect(repository.created[0].metrics).toMatchObject({ anomalies: [] });
  });

  it('stores null views and null metrics when the SNS read is unreadable', async () => {
    const { service, snsMetrics, repository } = build();
    snsMetrics.outcome = { kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' };

    await service.ensureSnapshot(collaboration(), 3);

    expect(repository.created).toEqual([
      {
        collaborationId: COLLAB,
        dayIndex: 3,
        views: null,
        takenAt: NOW,
        metrics: null,
      },
    ]);
  });

  it('rethrows a retryable SNS failure without saving a snapshot', async () => {
    const { service, snsMetrics, repository } = build();
    snsMetrics.outcome = new SnsReadFailedError('RATE_LIMITED');

    await expect(service.ensureSnapshot(collaboration(), 1)).rejects.toThrow(
      SnsReadFailedError,
    );
    expect(repository.created).toEqual([]);
  });

  it('still saves the snapshot with null metrics when building the metrics throws', async () => {
    const { service, snsMetrics, repository } = build();
    const broken = metricsOf();
    Object.defineProperty(broken, 'likes', {
      get() {
        throw new Error('boom');
      },
    });
    snsMetrics.outcome = { kind: 'VIEWS', views: 12000, metrics: broken };

    await service.ensureSnapshot(collaboration(), 1);

    expect(repository.created).toHaveLength(1);
    expect(repository.created[0]).toMatchObject({
      views: 12000,
      metrics: null,
    });
  });

  it('does not judge low engagement for a platform that gives no likes', async () => {
    const { service, snsMetrics, repository } = build();
    const noLikes = metricsOf();
    delete noLikes.likes;
    snsMetrics.outcome = { kind: 'VIEWS', views: 50000, metrics: noLikes };

    await service.ensureSnapshot(collaboration(), 0);

    expect(repository.created[0].metrics).toMatchObject({ anomalies: [] });
  });

  it('does nothing when the day already has a snapshot', async () => {
    const { service, snsMetrics, repository } = build();
    repository.snapshots.set(2, { views: 1 });

    await service.ensureSnapshot(collaboration(), 2);

    expect(snsMetrics.calls).toEqual([]);
    expect(repository.created).toEqual([]);
  });
});

describe('SettlementsService.ensureSnapshot on the legacy view count path', () => {
  it.each([
    ['a collaboration with no platform', INSTAGRAM_URL, null],
    ['NAVER_BLOG', 'https://blog.naver.com/haru/223456789012', '223456789012'],
  ])(
    'reads %s exactly as before and stores null metrics',
    async (label, url, postKey) => {
      const { service, snsMetrics, repository, instagram, viewCount } = build();
      const platform = label === 'NAVER_BLOG' ? 'NAVER_BLOG' : null;
      const target = collaboration({
        submittedUrl: url,
        platform,
        postKey,
      });

      await service.ensureSnapshot(target, 2);

      expect(snsMetrics.calls).toEqual([]);
      expect(instagram.calls).toEqual([CREATOR]);
      expect(viewCount.calls).toEqual([{ url, submittedAt: SUBMITTED }]);
      expect(repository.created).toEqual([
        {
          collaborationId: COLLAB,
          dayIndex: 2,
          views: 4320,
          takenAt: NOW,
          metrics: null,
        },
      ]);
    },
  );

  it('stores null views without calling the view count when no Instagram account is connected', async () => {
    const { service, repository, instagram, viewCount } = build();
    instagram.connected = false;

    // platform 열이 없던 시절의 옛 인스타그램 협업은 옛 길에 남아 거울 연결을 본다.
    await service.ensureSnapshot(
      collaboration({
        submittedUrl: INSTAGRAM_URL,
        platform: null,
        postKey: null,
      }),
      1,
    );

    expect(viewCount.calls).toEqual([]);
    expect(repository.created[0]).toMatchObject({ views: null, metrics: null });
  });

  it('keeps a row whose platform column is null on the legacy path even if its URL parses as TikTok', async () => {
    // 설계 Ruling 8: 길은 열(collaboration.platform)로 가른다. 주소 해석 결과로 가르면
    // platform 열이 없던 시절의 행이 새 길로 새어 간다.
    const { service, snsMetrics, repository, instagram, viewCount } = build();

    await service.ensureSnapshot(
      collaboration({ platform: null, postKey: null }),
      2,
    );

    expect(snsMetrics.calls).toEqual([]);
    expect(instagram.calls).toEqual([CREATOR]);
    expect(viewCount.calls).toEqual([
      { url: TIKTOK_URL, submittedAt: SUBMITTED },
    ]);
    expect(repository.created[0]).toMatchObject({ views: 4320, metrics: null });
  });

  it('stores null views when the view count is unavailable and rethrows other errors', async () => {
    const { service, repository, viewCount } = build();
    const target = collaboration({
      submittedUrl: INSTAGRAM_URL,
      platform: null,
      postKey: null,
    });

    viewCount.result = new ViewCountUnavailableError();
    await service.ensureSnapshot(target, 1);
    expect(repository.created[0]).toMatchObject({ views: null });

    viewCount.result = new Error('upstream');
    await expect(service.ensureSnapshot(target, 2)).rejects.toThrow('upstream');
    await expect(
      service.ensureSnapshot(target, 3, { finalAttempt: true }),
    ).resolves.toBeUndefined();
    expect(repository.created[1]).toMatchObject({ dayIndex: 3, views: null });
  });

  it('stores null views for a collaboration without a submitted link', async () => {
    const { service, repository, snsMetrics, viewCount } = build();

    await service.ensureSnapshot(
      collaboration({ submittedUrl: null, submittedAt: null }),
      0,
    );

    expect(snsMetrics.calls).toEqual([]);
    expect(viewCount.calls).toEqual([]);
    expect(repository.created[0]).toMatchObject({ views: null, metrics: null });
  });
});

import { Collaboration } from '@prisma/client';
import { TrackingLinksService } from '../../collab/tracking-links';
import { Clock } from '../../core/common/clock';
import { JobRunContext } from '../../core/jobs/job-scheduler';
import { NewSnapshot, SettlementsRepository } from './settlements.repository';
import { SettlementsService } from './settlements.service';

const COLLAB = '55555555-5555-4555-8555-555555555555';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const SUBMITTED = new Date('2026-12-01T03:00:00.000Z');
const NOW = new Date('2026-12-03T03:00:00.000Z');

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

class FakeRepository extends SettlementsRepository {
  snapshots = new Map<number, { views: number | null }>();
  created: NewSnapshot[] = [];
  constructor() {
    super(null as never);
  }
  findSnapshot(_collaborationId: string, dayIndex: number) {
    return Promise.resolve((this.snapshots.get(dayIndex) ?? null) as never);
  }
  createSnapshotIfAbsent(row: NewSnapshot) {
    this.created.push(row);
    return Promise.resolve(true);
  }
}

class FakeTrackingLinks {
  calls: Array<{ collaborationId: string; until: Date }> = [];
  clicks: number | Error = 7;
  cumulativeClicks(collaborationId: string, until: Date): Promise<number> {
    this.calls.push({ collaborationId, until });
    if (this.clicks instanceof Error) return Promise.reject(this.clicks);
    return Promise.resolve(this.clicks);
  }
}

const BLOG_TERMS = {
  format: 'BLOG',
  pieces: 1,
  voucherName: null,
  voucherValue: null,
  voucherPeople: null,
  fixedCash: 0,
  viewRatePerThousand: 200,
  perViewCap: 60000,
  usageRights: 'NONE',
};

function blog(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: COLLAB,
    creatorId: CREATOR,
    submittedUrl: 'https://blog.naver.com/haru_blog/223000000001',
    submittedAt: SUBMITTED,
    platform: 'NAVER_BLOG',
    postKey: 'haru_blog/223000000001',
    terms: BLOG_TERMS,
    ...over,
  } as unknown as Collaboration;
}

function build() {
  const repository = new FakeRepository();
  const trackingLinks = new FakeTrackingLinks();
  const instagramCalls: string[] = [];
  const instagram = {
    getConnection: (creatorId: string) => {
      instagramCalls.push(creatorId);
      return Promise.resolve(null);
    },
  };
  const viewCountCalls: unknown[] = [];
  const viewCount = {
    read: (input: unknown) => {
      viewCountCalls.push(input);
      return Promise.resolve(1);
    },
  };
  const service = new SettlementsService(
    repository,
    null as never,
    instagram as never,
    viewCount as never,
    null as never,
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
    trackingLinks as unknown as TrackingLinksService,
  );
  return { service, repository, trackingLinks, instagramCalls, viewCountCalls };
}

describe('SettlementsService.ensureSnapshot for blog clicks', () => {
  it('stores the cumulative clicks as the views and as metrics.clicks without any external read', async () => {
    const {
      service,
      repository,
      trackingLinks,
      instagramCalls,
      viewCountCalls,
    } = build();

    await service.ensureSnapshot(blog(), 2);

    expect(trackingLinks.calls).toEqual([
      { collaborationId: COLLAB, until: NOW },
    ]);
    expect(instagramCalls).toEqual([]);
    expect(viewCountCalls).toEqual([]);
    expect(repository.created).toEqual([
      {
        collaborationId: COLLAB,
        dayIndex: 2,
        views: 7,
        takenAt: NOW,
        metrics: {
          v: 1,
          platform: 'NAVER_BLOG',
          viewsMetricName: 'clicks',
          clicks: 7,
          anomalies: [],
        },
      },
    ]);
  });

  it('stores zero, never null, when nobody clicked yet', async () => {
    const { service, repository, trackingLinks } = build();
    trackingLinks.clicks = 0;

    await service.ensureSnapshot(blog(), 0);

    expect(repository.created[0]).toMatchObject({
      views: 0,
      metrics: { clicks: 0, anomalies: [] },
    });
  });

  it('works for a tistory post the same way', async () => {
    const { service, repository } = build();

    await service.ensureSnapshot(
      blog({ platform: 'TISTORY', postKey: '12' }),
      1,
    );

    expect(repository.created[0]).toMatchObject({
      views: 7,
      metrics: { platform: 'TISTORY', clicks: 7 },
    });
  });

  it('flags a daily jump at the click threshold of 10 times and at least 300', async () => {
    const { service, repository, trackingLinks } = build();
    repository.snapshots.set(1, { views: 40 });
    trackingLinks.clicks = 400;

    await service.ensureSnapshot(blog(), 2);

    expect(repository.created[0].metrics).toMatchObject({
      anomalies: ['DAILY_JUMP'],
    });
  });

  it('does not flag a jump below 300 clicks even when it is ten times larger', async () => {
    const { service, repository, trackingLinks } = build();
    repository.snapshots.set(1, { views: 20 });
    trackingLinks.clicks = 299;

    await service.ensureSnapshot(blog(), 2);

    expect(repository.created[0].metrics).toMatchObject({ anomalies: [] });
  });

  it('cuts a late job at the end of its own day so later clicks do not leak into an earlier day', async () => {
    const { service, repository, trackingLinks } = build();

    // NOW는 제출 뒤 이틀째다. 1일째 작업이 이틀 늦게 돌아도 1일째 경계(제출 + 1일)까지만 센다.
    await service.ensureSnapshot(blog(), 1);

    expect(trackingLinks.calls).toEqual([
      {
        collaborationId: COLLAB,
        until: new Date(SUBMITTED.getTime() + 24 * 60 * 60 * 1000),
      },
    ]);
    expect(repository.created[0].dayIndex).toBe(1);
  });

  it('counts until the job time when the job runs before its day boundary', async () => {
    const { service, trackingLinks } = build();

    await service.ensureSnapshot(blog(), 5);

    expect(trackingLinks.calls).toEqual([
      { collaborationId: COLLAB, until: NOW },
    ]);
  });

  it('rethrows a failed click read before the final attempt and stores null on the last one', async () => {
    const { service, repository, trackingLinks } = build();
    const error = new Error('db down');
    trackingLinks.clicks = error;

    await expect(service.ensureSnapshot(blog(), 1)).rejects.toBe(error);
    expect(repository.created).toEqual([]);

    const last: JobRunContext = { finalAttempt: true };
    await service.ensureSnapshot(blog(), 1, last);

    expect(repository.created[0]).toMatchObject({ views: null, metrics: null });
  });

  it('stores null views when the post was never submitted', async () => {
    const { service, repository, trackingLinks } = build();

    await service.ensureSnapshot(blog({ submittedUrl: null }), 1);

    expect(trackingLinks.calls).toEqual([]);
    expect(repository.created[0]).toMatchObject({ views: null, metrics: null });
  });
});

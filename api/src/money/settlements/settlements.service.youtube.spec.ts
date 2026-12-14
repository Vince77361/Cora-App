import { Collaboration } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { ExternalServiceError } from '../../core/integrations/http/external-service-error';
import {
  YoutubeQuotaError,
  YoutubeStatsPort,
  YoutubeVideoNotFoundError,
  type YoutubeVideoStats,
} from '../../core/integrations/youtube';
import { JobRunContext } from '../../core/jobs/job-scheduler';
import { NewSnapshot, SettlementsRepository } from './settlements.repository';
import { SettlementsService } from './settlements.service';

const COLLAB = '44444444-4444-4444-8444-444444444444';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const SUBMITTED = new Date('2026-12-01T03:00:00.000Z');
const NOW = new Date('2026-12-03T03:00:00.000Z');
const VIDEO_ID = 'dQw4w9WgXcQ';
const SHORTS_URL = `https://www.youtube.com/shorts/${VIDEO_ID}`;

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

class FakeYoutube extends YoutubeStatsPort {
  calls: string[] = [];
  result: YoutubeVideoStats | Error = {
    channelId: 'UC_mine',
    views: 1200,
    likes: 80,
    comments: 5,
    publishedAt: SUBMITTED,
  };
  readVideo(videoId: string): Promise<YoutubeVideoStats> {
    this.calls.push(videoId);
    if (this.result instanceof Error) return Promise.reject(this.result);
    return Promise.resolve(this.result);
  }
}

function shorts(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: COLLAB,
    creatorId: CREATOR,
    submittedUrl: SHORTS_URL,
    submittedAt: SUBMITTED,
    platform: 'YOUTUBE',
    postKey: VIDEO_ID,
    ...over,
  } as Collaboration;
}

function build() {
  const repository = new FakeRepository();
  const youtube = new FakeYoutube();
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
    youtube,
    null as never,
  );
  return { service, repository, youtube, instagramCalls, viewCountCalls };
}

describe('SettlementsService.ensureSnapshot for YouTube Shorts', () => {
  it('reads the views without an Instagram connection and stores the metrics', async () => {
    const { service, repository, youtube, instagramCalls, viewCountCalls } =
      build();

    await service.ensureSnapshot(shorts(), 2);

    expect(youtube.calls).toEqual([VIDEO_ID]);
    expect(instagramCalls).toEqual([]);
    expect(viewCountCalls).toEqual([]);
    expect(repository.created).toEqual([
      {
        collaborationId: COLLAB,
        dayIndex: 2,
        views: 1200,
        takenAt: NOW,
        metrics: {
          v: 1,
          platform: 'YOUTUBE',
          viewsMetricName: 'viewCount',
          likes: 80,
          comments: 5,
          anomalies: [],
        },
      },
    ]);
  });

  it('omits likes and comments that the uploader hid', async () => {
    const { service, repository, youtube } = build();
    youtube.result = {
      channelId: 'UC_mine',
      views: 50,
      likes: null,
      comments: null,
      publishedAt: SUBMITTED,
    };

    await service.ensureSnapshot(shorts(), 1);

    expect(repository.created[0].views).toBe(50);
    const metrics = repository.created[0].metrics as Record<string, unknown>;
    expect(Object.keys(metrics)).not.toContain('likes');
    expect(Object.keys(metrics)).not.toContain('comments');
  });

  it('flags a sudden daily jump against the previous day snapshot', async () => {
    const { service, repository, youtube } = build();
    repository.snapshots.set(1, { views: 400 });
    youtube.result = {
      channelId: 'UC_mine',
      views: 9000,
      likes: 900,
      comments: 1,
      publishedAt: SUBMITTED,
    };

    await service.ensureSnapshot(shorts(), 2);

    expect(repository.created[0].metrics).toMatchObject({
      anomalies: ['DAILY_JUMP'],
    });
  });

  it('stores null views and null metrics when the video is gone', async () => {
    const { service, repository, youtube } = build();
    youtube.result = new YoutubeVideoNotFoundError();

    await service.ensureSnapshot(shorts(), 3);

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

  it('stores null, never zero, when the stats give a broken view count', async () => {
    const { service, repository, youtube } = build();
    youtube.result = {
      channelId: 'UC_mine',
      views: -3,
      likes: null,
      comments: null,
      publishedAt: SUBMITTED,
    };

    await service.ensureSnapshot(shorts(), 1);

    expect(repository.created[0]).toMatchObject({ views: null, metrics: null });
  });

  it('stores null views for a Shorts row that has no post key', async () => {
    const { service, repository, youtube } = build();

    await service.ensureSnapshot(shorts({ postKey: null }), 1);

    expect(youtube.calls).toEqual([]);
    expect(repository.created[0]).toMatchObject({ views: null, metrics: null });
  });

  it.each([
    ['quota', new YoutubeQuotaError()],
    ['network', new ExternalServiceError('youtube', 'TIMEOUT')],
  ])(
    'rethrows a retryable %s failure unless it is the final attempt',
    async (_name, error) => {
      const { service, repository, youtube } = build();
      youtube.result = error;

      await expect(service.ensureSnapshot(shorts(), 1)).rejects.toBe(error);
      expect(repository.created).toEqual([]);

      const last: JobRunContext = { finalAttempt: true };
      await service.ensureSnapshot(shorts(), 1, last);

      expect(repository.created).toEqual([
        {
          collaborationId: COLLAB,
          dayIndex: 1,
          views: null,
          takenAt: NOW,
          metrics: null,
        },
      ]);
    },
  );

  it('rethrows an unexpected error before the final attempt too', async () => {
    const { service, youtube } = build();
    youtube.result = new Error('boom');

    await expect(service.ensureSnapshot(shorts(), 1)).rejects.toThrow('boom');
  });
});

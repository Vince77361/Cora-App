import { TrackingLinksService } from '../../collab/tracking-links';
import { RetentionPurgeService } from './retention-purge.service';
import { SettlementsRepository } from './settlements.repository';

const NOW = new Date('2026-12-20T20:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

class FakeRepository {
  targets = { youtube: [] as string[], blog: [] as string[] };
  cutoffs: Date[] = [];
  cleared: string[][] = [];
  failClear = false;
  retentionTargets(cutoff: Date) {
    this.cutoffs.push(cutoff);
    return Promise.resolve(this.targets);
  }
  clearYoutubeStats(ids: string[]) {
    if (this.failClear) return Promise.reject(new Error('db down'));
    this.cleared.push(ids);
    return Promise.resolve(ids.length);
  }
}

class FakeTracking {
  purged: string[][] = [];
  purgeClicksBefore(ids: string[]) {
    this.purged.push(ids);
    return Promise.resolve(ids.length * 3);
  }
}

describe('RetentionPurgeService', () => {
  let repository: FakeRepository;
  let tracking: FakeTracking;
  let service: RetentionPurgeService;

  beforeEach(() => {
    repository = new FakeRepository();
    tracking = new FakeTracking();
    service = new RetentionPurgeService(
      repository as unknown as SettlementsRepository,
      tracking as unknown as TrackingLinksService,
    );
  });

  it('looks for confirmations at least 30 days old', async () => {
    await service.run(NOW);
    expect(repository.cutoffs).toEqual([new Date(NOW.getTime() - 30 * DAY_MS)]);
  });

  it('clears the Shorts stats and deletes the blog click rows it found', async () => {
    repository.targets = { youtube: ['y1', 'y2'], blog: ['b1'] };
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 2,
      clicksDeleted: 3,
    });
    expect(repository.cleared).toEqual([['y1', 'y2']]);
    expect(tracking.purged).toEqual([['b1']]);
  });

  it('does nothing when no collaboration is old enough', async () => {
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 0,
      clicksDeleted: 0,
    });
    expect(repository.cleared).toEqual([]);
    expect(tracking.purged).toEqual([]);
  });

  it('still deletes the click rows when clearing the Shorts stats fails, then reports the failure so the queue retries', async () => {
    repository.targets = { youtube: ['y1'], blog: ['b1'] };
    repository.failClear = true;
    await expect(service.run(NOW)).rejects.toThrow('db down');
    expect(tracking.purged).toEqual([['b1']]);
  });
});

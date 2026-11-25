import { Logger } from '@nestjs/common';
import { CollaborationStage } from '@prisma/client';
import { FakeClock } from '../../test/support/fake-clock';
import { JobPayload, JobScheduler } from '../jobs/job-scheduler';
import type { JobName } from '../jobs/job-names';
import {
  CollaborationEndingsService,
  draftCleanupJobKey,
} from './collaboration-endings.service';
import {
  EndedCollaborationRow,
  KeepRepository,
  NewKeepEntry,
} from './keep.repository';

const BRAND = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const COLLABORATION = '44444444-4444-4444-8444-444444444444';
const NOON = new Date('2026-11-11T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

// 손으로 쓴 가짜 저장소: 읽은 협업 행과 넣은 줄을 그대로 보관한다. 같은 (소유자, 협업) 줄은 건드리지 않는다.
class FakeKeepRepository {
  entries: NewKeepEntry[] = [];
  insertCalls = 0;
  failInsert = false;
  liveDraft = false;
  constructor(public row: EndedCollaborationRow | null) {}

  findCollaboration(): Promise<EndedCollaborationRow | null> {
    return Promise.resolve(this.row);
  }
  insertEntries(entries: NewKeepEntry[]): Promise<number> {
    this.insertCalls += 1;
    if (this.failInsert) return Promise.reject(new Error('저장 실패'));
    let added = 0;
    for (const entry of entries) {
      const exists = this.entries.some(
        (e) =>
          e.ownerId === entry.ownerId &&
          e.collaborationId === entry.collaborationId,
      );
      if (exists) continue;
      this.entries.push(entry);
      added += 1;
    }
    return Promise.resolve(added);
  }
  hasLiveDraft(): Promise<boolean> {
    return Promise.resolve(this.liveDraft);
  }
}

class FakeScheduler extends JobScheduler {
  scheduled: {
    name: JobName;
    payload: JobPayload;
    runAt: Date;
    key: string;
  }[] = [];
  fail = false;
  attempts = 0;
  schedule(
    name: JobName,
    payload: JobPayload,
    runAt: Date,
    key: string,
  ): Promise<void> {
    this.attempts += 1;
    if (this.fail) return Promise.reject(new Error('Redis 장애'));
    if (!this.scheduled.some((s) => s.key === key)) {
      this.scheduled.push({ name, payload, runAt, key });
    }
    return Promise.resolve();
  }
  cancel(): Promise<void> {
    return Promise.resolve();
  }
}

function row(over: Partial<EndedCollaborationRow> = {}): EndedCollaborationRow {
  return {
    id: COLLABORATION,
    kind: 'BRAND_CONTRACT',
    stage: 'SETTLED',
    fundedAt: NOON,
    commissionerId: BRAND,
    creatorId: CREATOR,
    dropReason: null,
    droppedById: null,
    stageBeforeHalt: null,
    deliveryStatus: null,
    ...over,
  };
}

function setup(over: Partial<EndedCollaborationRow> | null = {}) {
  const repository = new FakeKeepRepository(over === null ? null : row(over));
  const scheduler = new FakeScheduler();
  const service = new CollaborationEndingsService(
    repository as unknown as KeepRepository,
    scheduler,
    new FakeClock(NOON),
  );
  return { repository, scheduler, service };
}

describe('CollaborationEndingsService.onEnded', () => {
  it('creates completed entries for both sides at the current time', async () => {
    const { repository, service } = setup();
    await service.onEnded(COLLABORATION);
    expect(repository.entries).toEqual([
      {
        ownerId: BRAND,
        counterpartId: CREATOR,
        collaborationId: COLLABORATION,
        kind: 'COMPLETED',
        dropReason: null,
        endedAt: NOON,
      },
      {
        ownerId: CREATOR,
        counterpartId: BRAND,
        collaborationId: COLLABORATION,
        kind: 'COMPLETED',
        dropReason: null,
        endedAt: NOON,
      },
    ]);
  });

  it('hands the delivery confirmation status to the keep rules', async () => {
    const { repository, service } = setup({
      kind: 'STORE_OFFER',
      stage: 'REFUNDED',
      deliveryStatus: 'DISPUTED',
    });
    await service.onEnded(COLLABORATION);
    expect(repository.entries.map((e) => e.dropReason)).toEqual([
      'HALTED_REFUND',
      'HALTED_REFUND',
    ]);
  });

  it('does nothing for a collaboration that is not in an end stage', async () => {
    for (const stage of [
      'INQUIRY',
      'MATCHED',
      'CONTRACTED',
      'PUBLISHED',
      'HALTED',
      'FUNDED',
    ] as CollaborationStage[]) {
      const { repository, scheduler, service } = setup({ stage });
      repository.liveDraft = true;
      await service.onEnded(COLLABORATION);
      expect(repository.insertCalls).toBe(0);
      expect(scheduler.scheduled).toEqual([]);
    }
  });

  it('does nothing when the collaboration is gone', async () => {
    const { repository, service } = setup(null);
    await service.onEnded(COLLABORATION);
    expect(repository.insertCalls).toBe(0);
  });

  it('gives the same result when it is called many times', async () => {
    const { repository, service } = setup();
    await service.onEnded(COLLABORATION);
    await service.onEnded(COLLABORATION);
    await service.onEnded(COLLABORATION);
    expect(repository.entries).toHaveLength(2);
  });

  it('never touches the job queue, even for a brand contract with a live draft', async () => {
    // 돈이 움직이는 트랜잭션 안에서 부르므로 Redis(작업 등록)를 거치면 안 된다: 등록은 커밋 뒤의 scheduleDraftCleanupAfterEnd가 한다.
    const { repository, scheduler, service } = setup();
    repository.liveDraft = true;
    scheduler.fail = true;
    await service.onEnded(COLLABORATION);
    expect(repository.entries).toHaveLength(2);
    expect(scheduler.scheduled).toEqual([]);
    expect(scheduler.attempts).toBe(0);
  });

  it('uses the stage given before a drop to skip an inquiry drop', async () => {
    const dropped = {
      kind: 'BRAND_CONTRACT',
      stage: 'DROPPED',
      dropReason: 'BUDGET',
      droppedById: CREATOR,
      fundedAt: null,
    } as const;
    // drop은 협업의 stageBeforeHalt를 채우지 않으므로 직전 단계를 넘겨야 한다.
    const fromInquiry = setup(dropped);
    await fromInquiry.service.onEnded(COLLABORATION, undefined, 'INQUIRY');
    expect(fromInquiry.repository.entries).toEqual([]);

    const fromMatched = setup(dropped);
    await fromMatched.service.onEnded(COLLABORATION, undefined, 'MATCHED');
    expect(
      fromMatched.repository.entries.map((e) => [e.ownerId, e.dropReason]),
    ).toEqual([
      [BRAND, 'ENDED_BY_OTHER'],
      [CREATOR, 'BUDGET'],
    ]);

    // 안 넘기면 협업 행의 stageBeforeHalt를 쓴다(기존 모양 그대로 부를 수 있다).
    const stored = setup({ ...dropped, stageBeforeHalt: 'INQUIRY' });
    await stored.service.onEnded(COLLABORATION);
    expect(stored.repository.entries).toEqual([]);
  });

  it('creates nothing for the endings the rules leave out', async () => {
    const cases: Partial<EndedCollaborationRow>[] = [
      { stage: 'DROPPED', dropReason: 'BLOCKED', droppedById: BRAND },
      { stage: 'DROPPED', dropReason: 'REQUEST_DECLINED', droppedById: BRAND },
      {
        kind: 'STORE_OFFER',
        stage: 'CANCELLED',
        fundedAt: null,
        commissionerId: BRAND,
      },
    ];
    for (const over of cases) {
      const { repository, service } = setup(over);
      await service.onEnded(COLLABORATION);
      expect(repository.entries).toEqual([]);
    }
  });

  it('passes a failure of the entry creation up so the ending can be rolled back', async () => {
    const { repository, service } = setup();
    repository.failInsert = true;
    await expect(service.onEnded(COLLABORATION)).rejects.toThrow('저장 실패');
  });
});

describe('CollaborationEndingsService.scheduleDraftCleanupAfterEnd', () => {
  it('schedules it 90 days after now for an ended brand contract with a live draft', async () => {
    const { repository, scheduler, service } = setup();
    repository.liveDraft = true;
    await service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    expect(scheduler.scheduled).toEqual([
      {
        name: 'draft-file-cleanup',
        payload: { collaborationId: COLLABORATION },
        runAt: new Date(NOON.getTime() + 90 * DAY),
        key: draftCleanupJobKey(COLLABORATION),
      },
    ]);
    expect(draftCleanupJobKey(COLLABORATION)).toBe(
      `draft-cleanup:${COLLABORATION}`,
    );
  });

  it('registers it for a refunded brand contract as well', async () => {
    const { repository, scheduler, service } = setup({ stage: 'REFUNDED' });
    repository.liveDraft = true;
    await service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    expect(scheduler.scheduled).toHaveLength(1);
  });

  it('registers it once however many times it is called', async () => {
    const { repository, scheduler, service } = setup();
    repository.liveDraft = true;
    await service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    await service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    await service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    expect(scheduler.scheduled).toHaveLength(1);
  });

  it('schedules nothing without a live draft or for a store collaboration', async () => {
    const none = setup();
    await none.service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    expect(none.scheduler.scheduled).toEqual([]);

    const store = setup({ kind: 'STORE_OFFER', stage: 'SETTLED' });
    store.repository.liveDraft = true;
    await store.service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    expect(store.scheduler.scheduled).toEqual([]);
  });

  it('schedules nothing while the collaboration is not in an end stage or is gone', async () => {
    for (const stage of [
      'INQUIRY',
      'CONTRACTED',
      'PUBLISHED',
      'HALTED',
    ] as CollaborationStage[]) {
      const { repository, scheduler, service } = setup({ stage });
      repository.liveDraft = true;
      await service.scheduleDraftCleanupAfterEnd(COLLABORATION);
      expect(scheduler.scheduled).toEqual([]);
    }
    const gone = setup(null);
    gone.repository.liveDraft = true;
    await gone.service.scheduleDraftCleanupAfterEnd(COLLABORATION);
    expect(gone.scheduler.scheduled).toEqual([]);
  });

  it('logs only the error name and does not throw when the job cannot be scheduled', async () => {
    const { repository, scheduler, service } = setup();
    repository.liveDraft = true;
    scheduler.fail = true;
    const quiet = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    await expect(
      service.scheduleDraftCleanupAfterEnd(COLLABORATION),
    ).resolves.toBeUndefined();
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(String(quiet.mock.calls[0][0])).toContain('Error');
    expect(String(quiet.mock.calls[0][0])).not.toContain('Redis 장애');
    quiet.mockRestore();
  });
});

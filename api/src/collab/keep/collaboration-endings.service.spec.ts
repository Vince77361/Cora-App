import { CollaborationStage } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { CollaborationEndingsService } from './collaboration-endings.service';
import {
  EndedCollaborationRow,
  KeepRepository,
  NewKeepEntry,
} from './keep.repository';

const OWNER = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const COLLABORATION = '44444444-4444-4444-8444-444444444444';
const NOON = new Date('2026-11-11T03:00:00.000Z');

// 손으로 쓴 가짜 저장소: 읽은 협업 행과 넣은 줄을 그대로 보관한다. 같은 (소유자, 협업) 줄은 건드리지 않는다.
class FakeKeepRepository {
  entries: NewKeepEntry[] = [];
  insertCalls = 0;
  failInsert = false;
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
}

function row(over: Partial<EndedCollaborationRow> = {}): EndedCollaborationRow {
  return {
    id: COLLABORATION,
    kind: 'STORE_OFFER',
    stage: 'SETTLED',
    fundedAt: NOON,
    commissionerId: OWNER,
    creatorId: CREATOR,
    deliveryStatus: null,
    ...over,
  };
}

function setup(over: Partial<EndedCollaborationRow> | null = {}) {
  const repository = new FakeKeepRepository(over === null ? null : row(over));
  const service = new CollaborationEndingsService(
    repository as unknown as KeepRepository,
    new FakeClock(NOON),
  );
  return { repository, service };
}

describe('CollaborationEndingsService.onEnded', () => {
  it('creates completed entries for both sides at the current time', async () => {
    const { repository, service } = setup();
    await service.onEnded(COLLABORATION);
    expect(repository.entries).toEqual([
      {
        ownerId: OWNER,
        counterpartId: CREATOR,
        collaborationId: COLLABORATION,
        kind: 'COMPLETED',
        dropReason: null,
        endedAt: NOON,
      },
      {
        ownerId: CREATOR,
        counterpartId: OWNER,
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
      'AWAITING_PAYMENT',
      'FUNDED',
      'COUNTING',
      'HALTED',
    ] as CollaborationStage[]) {
      const { repository, service } = setup({ stage });
      await service.onEnded(COLLABORATION);
      expect(repository.insertCalls).toBe(0);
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

  it('schedules no draft file cleanup when a collaboration ends', async () => {
    const { repository, service } = setup();
    await service.onEnded(COLLABORATION);
    expect(repository.entries).toHaveLength(2);
    // 초안 파일 정리 작업은 더 올리지 않는다: 커밋 뒤에 부를 등록 메서드가 없다.
    expect(CollaborationEndingsService.prototype).not.toHaveProperty(
      'scheduleDraftCleanupAfterEnd',
    );
  });

  it('creates nothing for the endings the rules leave out', async () => {
    const cases: Partial<EndedCollaborationRow>[] = [
      { stage: 'DROPPED' },
      { stage: 'CANCELLED', fundedAt: null },
      // 소프트 삭제되지 않은 채 남은 옛 브랜드 행이 와도 줄을 만들지 않는다.
      { kind: 'BRAND_CONTRACT', stage: 'SETTLED' },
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

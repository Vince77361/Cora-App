import type { Collaboration, CollaborationStage } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import type { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import { JobHandlerRegistry } from '../../jobs/job-handler-registry';
import type { DraftsRepository } from '../drafts/drafts.repository';
import { DraftFileCleanupHandler } from './draft-file-cleanup.handler';

const COLLAB = '00000000-0000-4000-8000-0000000000c1';
const DAY = 24 * 60 * 60 * 1000;
const ENDED_AT = new Date('2026-11-11T03:00:00.000Z');
const AFTER_90 = new Date(ENDED_AT.getTime() + 90 * DAY);

interface VersionRow {
  id: string;
  filesPurgedAt: Date | null;
  paths: string[];
}

function build(
  opts: {
    stage?: CollaborationStage;
    kind?: Collaboration['kind'];
    endedAt?: Date | null;
    now?: Date;
    versions?: VersionRow[];
    removeFails?: boolean;
    // 이 경로가 든 삭제만 한 번 실패한다(두 번째 판본에서 끊기는 부분 실패).
    failOncePath?: string;
  } = {},
) {
  const clock = new FakeClock(opts.now ?? AFTER_90);
  const storage = new FakeStoragePort(clock);
  if (opts.removeFails) {
    storage.remove = () => Promise.reject(new Error('storage down'));
  }
  let failLeft = opts.failOncePath ? 1 : 0;
  if (opts.failOncePath) {
    const remove = storage.remove.bind(storage);
    storage.remove = (bucket, paths) => {
      if (failLeft > 0 && paths.includes(opts.failOncePath as string)) {
        failLeft -= 1;
        return Promise.reject(new Error('storage down'));
      }
      return remove(bucket, paths);
    };
  }
  const jobs = new FakeJobScheduler(new JobHandlerRegistry());
  const versions = opts.versions ?? [
    { id: 'v1', filesPurgedAt: null, paths: ['c1/v1/a.mp4'] },
    { id: 'v2', filesPurgedAt: null, paths: ['c1/v2/b.mp4', 'c1/v2/c.jpg'] },
  ];
  const purged: string[] = [];
  const handler = new DraftFileCleanupHandler(
    {
      findById: () =>
        Promise.resolve({
          id: COLLAB,
          kind: opts.kind ?? 'BRAND_CONTRACT',
          stage: opts.stage ?? 'SETTLED',
        } as Collaboration),
    } as unknown as CollaborationsRepository,
    {
      endedAtOf: () =>
        Promise.resolve(opts.endedAt === undefined ? ENDED_AT : opts.endedAt),
      listUnpurgedFiles: () =>
        Promise.resolve(
          versions
            .filter((v) => v.filesPurgedAt === null && v.paths.length > 0)
            .map((v) => ({ id: v.id, paths: v.paths })),
        ),
      markPurged: (id: string, now: Date) => {
        const row = versions.find((v) => v.id === id && !v.filesPurgedAt);
        if (row) {
          row.filesPurgedAt = now;
          purged.push(id);
        }
        return Promise.resolve(Boolean(row));
      },
    } as unknown as DraftsRepository,
    storage,
    jobs,
    clock,
  );
  return { handler, storage, jobs, versions, purged, clock };
}

const payload = { collaborationId: COLLAB };

describe('DraftFileCleanupHandler', () => {
  it('removes every draft file and stamps the versions it purged once 90 days have passed', async () => {
    const t = build();
    await t.handler.run(payload);
    expect(t.storage.removed).toEqual([
      { bucket: 'drafts', paths: ['c1/v1/a.mp4'] },
      { bucket: 'drafts', paths: ['c1/v2/b.mp4', 'c1/v2/c.jpg'] },
    ]);
    expect(t.versions.map((v) => v.filesPurgedAt)).toEqual([
      AFTER_90,
      AFTER_90,
    ]);
  });

  it('does nothing more when it runs twice', async () => {
    const t = build();
    await t.handler.run(payload);
    await t.handler.run(payload);
    expect(t.storage.removed).toHaveLength(2);
    expect(t.purged).toEqual(['v1', 'v2']);
  });

  it('keeps the stamp of a version that was purged before', async () => {
    const earlier = new Date('2026-12-01T00:00:00.000Z');
    const t = build({
      versions: [
        { id: 'v1', filesPurgedAt: earlier, paths: ['c1/v1/a.mp4'] },
        { id: 'v2', filesPurgedAt: null, paths: ['c1/v2/b.mp4'] },
      ],
    });
    await t.handler.run(payload);
    expect(t.versions[0].filesPurgedAt).toEqual(earlier);
    expect(t.storage.removed).toEqual([
      { bucket: 'drafts', paths: ['c1/v2/b.mp4'] },
    ]);
  });

  it('does not stamp a version whose files could not be removed, and lets the queue retry', async () => {
    const t = build({ removeFails: true });
    await expect(t.handler.run(payload)).rejects.toThrow('storage down');
    expect(t.versions.every((v) => v.filesPurgedAt === null)).toBe(true);
  });

  it('keeps the versions it purged when a later version fails, and only the failed one is removed on the retry', async () => {
    const t = build({ failOncePath: 'c1/v2/b.mp4' });
    await expect(t.handler.run(payload)).rejects.toThrow('storage down');
    // 첫 판본은 지우고 찍혔고, 둘째는 지우지 못해 찍히지 않았다.
    expect(t.purged).toEqual(['v1']);
    expect(t.versions[1].filesPurgedAt).toBeNull();

    await t.handler.run(payload);
    // 다시 돌 때 이미 찍힌 첫 판본은 건드리지 않고 둘째만 지운다.
    expect(t.purged).toEqual(['v1', 'v2']);
    expect(t.storage.removed).toEqual([
      { bucket: 'drafts', paths: ['c1/v1/a.mp4'] },
      { bucket: 'drafts', paths: ['c1/v2/b.mp4', 'c1/v2/c.jpg'] },
    ]);
  });

  it.each<CollaborationStage>([
    'CONTRACTED',
    'GUIDED',
    'REVIEWING',
    'APPROVED',
    'PUBLISHED',
    'HALTED',
    'COUNTING',
  ])(
    'does nothing when the collaboration is still in stage %s (an ending that rolled back)',
    async (stage) => {
      const t = build({ stage });
      await t.handler.run(payload);
      expect(t.storage.removed).toEqual([]);
      expect(t.purged).toEqual([]);
      expect(t.jobs.jobs).toEqual([]);
    },
  );

  it('does nothing for a store collaboration', async () => {
    const t = build({ kind: 'STORE_OFFER' });
    await t.handler.run(payload);
    expect(t.storage.removed).toEqual([]);
    expect(t.purged).toEqual([]);
  });

  it('does nothing when no ending was recorded', async () => {
    const t = build({ endedAt: null });
    await t.handler.run(payload);
    expect(t.storage.removed).toEqual([]);
  });

  it('does nothing before 90 days have passed and runs again at the 90th day', async () => {
    // 끝남이 롤백 뒤 늦게 다시 일어난 경우: 처음 올린 작업이 먼저 돈다.
    const now = new Date(AFTER_90.getTime() - DAY);
    const t = build({ now });
    await t.handler.run(payload);
    expect(t.storage.removed).toEqual([]);
    expect(t.purged).toEqual([]);
    expect(t.jobs.jobs).toEqual([
      {
        name: 'draft-file-cleanup',
        payload,
        runAt: AFTER_90,
        jobKey: `draft-cleanup:${COLLAB}:${AFTER_90.getTime()}`,
        status: 'pending',
      },
    ]);
    // 두 번 돌아도 같은 키라 한 건이다.
    await t.handler.run(payload);
    expect(t.jobs.jobs).toHaveLength(1);
  });

  it('purges at the exact 90th day', async () => {
    const t = build({ now: AFTER_90 });
    await t.handler.run(payload);
    expect(t.purged).toEqual(['v1', 'v2']);
  });

  it('fails a job that carries no collaboration id so the queue shows it', async () => {
    const t = build();
    await expect(t.handler.run({ draftId: 'x' } as never)).rejects.toThrow(
      'collaborationId',
    );
  });
});

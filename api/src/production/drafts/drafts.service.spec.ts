import { Logger } from '@nestjs/common';
import { Collaboration, CollaborationStage, Prisma } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import { draftBrandReminderRunAt } from '../../collaborations/collaboration-jobs';
import { AppError } from '../../common/errors/app-error';
import { DraftsService } from './drafts.service';
import type { DraftWithParts } from './drafts.repository';

const NOW = new Date('2026-11-20T03:00:00.000Z');
const BRAND = 'brand-1';
const CREATOR = 'creator-1';
const STRANGER = 'stranger-1';
const COLLAB = '00000000-0000-4000-8000-0000000000c1';
const VIDEO = { contentType: 'video/mp4', sizeBytes: 30_000_000 };
const REEL = [{ pieceIndex: 1, durationSec: 20, files: [VIDEO] }];

// 판본 id는 실제처럼 uuid 꼴이어야 서비스의 id 검사를 지난다.
function nextDraftId(state: { nextId: number }): string {
  return `00000000-0000-4000-8000-${String(state.nextId++).padStart(12, '0')}`;
}

type Scope = 'NONE' | 'GUIDE_1' | 'DRAFT_1' | 'DRAFT_2';

function build(
  opts: {
    stage?: CollaborationStage;
    kind?: Collaboration['kind'];
    scope?: Scope;
    extra?: number;
    // 배열이면 부를 때마다 하나씩 꺼낸다(마지막 값은 계속 쓴다). 첫 호출과 두 번째 호출의 답이 다른 경합을 흉내 낸다.
    pendingRevision?: boolean | boolean[];
    // 이 단계로 옮기려는 advance가 0행으로 지는 경우(다른 요청이 먼저 단계를 바꾼 경합)를 흉내 낸다.
    advanceLoses?: CollaborationStage;
    submitted?: number;
    uploading?: boolean;
    random?: () => number;
    notifyFails?: boolean;
    scheduleFails?: boolean;
    // 처음 setFileCode를 부를 때 유니크 위반을 던지는 횟수.
    uniqueViolations?: number;
  } = {},
) {
  const clock = new FakeClock(NOW);
  const storage = new FakeStoragePort(clock);
  const state = {
    stage: opts.stage ?? 'GUIDED',
    extra: opts.extra ?? 0,
    rows: [] as DraftWithParts[],
    abandonedPaths: [] as string[],
    nextId: 1,
    uniqueLeft: opts.uniqueViolations ?? 0,
    approvals: [] as string[],
    notified: [] as Record<string, unknown>[],
    scheduled: [] as {
      name: string;
      payload: unknown;
      runAt: Date;
      jobKey: string;
    }[],
    cancelled: [] as string[],
    codeDraws: 0,
    comments: [] as {
      id: string;
      draftVersionId: string;
      pieceIndex: number;
      authorId: string;
      positionKind: 'SECOND' | 'IMAGE' | 'BODY';
      position: number | null;
      text: string;
      createdAt: Date;
    }[],
    pendingCalls: 0,
  };
  const approvalRow = (draftVersionId: string) => ({
    id: `${draftVersionId}-a`,
    draftVersionId,
    creatorAdConfirmedAt: null as Date | null,
    brandAdConfirmedAt: null as Date | null,
    approvedAt: null as Date | null,
    approvedFileCodes: [] as string[],
    lastBrandActivityAt: null as Date | null,
    createdAt: NOW,
    updatedAt: NOW,
  });
  const draftRow = (
    status: DraftWithParts['status'],
    version: number,
  ): DraftWithParts => {
    const id = nextDraftId(state);
    return {
      id,
      collaborationId: COLLAB,
      version,
      status,
      submittedAt: status === 'SUBMITTED' ? NOW : null,
      filesPurgedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      approval: status === 'SUBMITTED' ? approvalRow(id) : null,
      pieces: [
        {
          id: `${id}-p1`,
          draftVersionId: id,
          collaborationId: COLLAB,
          pieceIndex: 1,
          kind: 'VIDEO',
          bodyText: null,
          durationSec: 20,
          fileCode: status === 'SUBMITTED' ? `A${10 + version}` : null,
          createdAt: NOW,
          updatedAt: NOW,
          files: [
            {
              id: `${id}-f1`,
              draftPieceId: `${id}-p1`,
              ordinal: 1,
              path: `${COLLAB}/v${version}/p1/1-old.mp4`,
              contentType: 'video/mp4',
              sizeBytes: 1,
              createdAt: NOW,
            },
          ],
        },
      ],
    };
  };
  for (let v = 1; v <= (opts.submitted ?? 0); v += 1) {
    state.rows.push(draftRow('SUBMITTED', v));
  }
  if (opts.uploading) {
    state.rows.push(draftRow('UPLOADING', (opts.submitted ?? 0) + 1));
  }
  const collaboration = (): Collaboration =>
    ({
      id: COLLAB,
      kind: opts.kind ?? 'BRAND_CONTRACT',
      stage: state.stage,
      commissionerId: BRAND,
      creatorId: CREATOR,
      extraRevisionsAllowed: state.extra,
    }) as Collaboration;
  const drafts = {
    // 실제 트랜잭션처럼, 오류로 끝나면 안에서 바꾼 것을 되돌린다.
    transaction: async (run: (tx: object) => Promise<unknown>) => {
      const snapshot = structuredClone(state.rows);
      const approvals = [...state.approvals];
      const comments = [...state.comments];
      const stage = state.stage;
      try {
        return await run({});
      } catch (error) {
        state.stage = stage;
        state.rows = snapshot;
        state.approvals = approvals;
        state.comments = comments;
        throw error;
      }
    },
    markSubmitted: (id: string, now: Date) => {
      const row = state.rows.find((r) => r.id === id);
      if (!row || row.status !== 'UPLOADING') return Promise.resolve(false);
      row.status = 'SUBMITTED';
      row.submittedAt = now;
      return Promise.resolve(true);
    },
    takenFileCodes: () =>
      Promise.resolve(
        new Set(
          state.rows.flatMap((r) =>
            r.pieces.flatMap((p) => (p.fileCode ? [p.fileCode] : [])),
          ),
        ),
      ),
    setFileCode: (pieceId: string, code: string) => {
      if (state.uniqueLeft > 0) {
        state.uniqueLeft -= 1;
        return Promise.reject(
          new Prisma.PrismaClientKnownRequestError('unique', {
            code: 'P2002',
            clientVersion: 'test',
          }),
        );
      }
      for (const r of state.rows) {
        for (const p of r.pieces) if (p.id === pieceId) p.fileCode = code;
      }
      return Promise.resolve();
    },
    createApproval: (draftId: string) => {
      state.approvals.push(draftId);
      const row = state.rows.find((r) => r.id === draftId);
      if (row) row.approval = approvalRow(draftId);
      return Promise.resolve();
    },
    latestSubmitted: () => {
      const rows = state.rows
        .filter((r) => r.status === 'SUBMITTED')
        .sort((a, b) => b.version - a.version);
      return Promise.resolve(
        rows[0] ? { id: rows[0].id, version: rows[0].version } : null,
      );
    },
    listComments: (draftVersionId: string) =>
      Promise.resolve(
        state.comments
          .filter((c) => c.draftVersionId === draftVersionId)
          .sort(
            (a, b) =>
              a.pieceIndex - b.pieceIndex ||
              (a.position ?? -1) - (b.position ?? -1) ||
              a.createdAt.getTime() - b.createdAt.getTime(),
          ),
      ),
    createComment: (input: {
      draftVersionId: string;
      pieceIndex: number;
      authorId: string;
      positionKind: 'SECOND' | 'IMAGE' | 'BODY';
      position: number | null;
      text: string;
    }) => {
      const row = {
        id: `00000000-0000-4000-9000-${String(state.comments.length + 1).padStart(12, '0')}`,
        ...input,
        createdAt: NOW,
      };
      state.comments.push(row);
      return Promise.resolve(row);
    },
    touchBrandActivity: (draftVersionId: string, now: Date) => {
      const row = state.rows.find((r) => r.id === draftVersionId);
      if (row?.approval) row.approval.lastBrandActivityAt = now;
      return Promise.resolve();
    },
    approve: (draftVersionId: string, now: Date, fileCodes: string[]) => {
      const approval = state.rows.find(
        (r) => r.id === draftVersionId,
      )?.approval;
      if (
        !approval ||
        !approval.creatorAdConfirmedAt ||
        !approval.brandAdConfirmedAt ||
        approval.approvedAt
      ) {
        return Promise.resolve(false);
      }
      approval.approvedAt = now;
      approval.approvedFileCodes = fileCodes;
      approval.lastBrandActivityAt = now;
      return Promise.resolve(true);
    },
    setAdConfirmation: (
      draftVersionId: string,
      role: 'COMMISSIONER' | 'CREATOR',
      at: Date | null,
      now: Date,
    ) => {
      const approval = state.rows.find(
        (r) => r.id === draftVersionId,
      )?.approval;
      if (!approval || approval.approvedAt) return Promise.resolve(false);
      if (role === 'CREATOR') approval.creatorAdConfirmedAt = at;
      else {
        approval.brandAdConfirmedAt = at;
        approval.lastBrandActivityAt = now;
      }
      return Promise.resolve(true);
    },
    submittedIdsBefore: (_c: string, version: number) =>
      Promise.resolve(
        state.rows
          .filter((r) => r.status === 'SUBMITTED' && r.version < version)
          .map((r) => r.id),
      ),
    countSubmitted: () =>
      Promise.resolve(
        state.rows.filter((r) => r.status === 'SUBMITTED').length,
      ),
    findUploading: () =>
      Promise.resolve(state.rows.find((r) => r.status === 'UPLOADING') ?? null),
    listSubmitted: () =>
      Promise.resolve(
        state.rows
          .filter((r) => r.status === 'SUBMITTED')
          .sort((a, b) => b.version - a.version),
      ),
    findById: (id: string) =>
      Promise.resolve(state.rows.find((r) => r.id === id) ?? null),
    abandonUploading: () => {
      const row = state.rows.find((r) => r.status === 'UPLOADING');
      if (!row) return Promise.resolve([]);
      row.status = 'ABANDONED';
      const paths = row.pieces.flatMap((p) => p.files.map((f) => f.path));
      state.abandonedPaths.push(...paths);
      return Promise.resolve(paths);
    },
    markAbandoned: (id: string) => {
      const row = state.rows.find((r) => r.id === id);
      if (!row || row.status !== 'UPLOADING') return Promise.resolve(false);
      row.status = 'ABANDONED';
      return Promise.resolve(true);
    },
    createVersion: (input: {
      collaborationId: string;
      version: number;
      pieces: {
        pieceIndex: number;
        kind: DraftWithParts['pieces'][number]['kind'];
        bodyText: string | null;
        durationSec: number | null;
        files: {
          ordinal: number;
          path: string;
          contentType: string;
          sizeBytes: number;
        }[];
      }[];
    }) => {
      const id = nextDraftId(state);
      const row: DraftWithParts = {
        id,
        collaborationId: input.collaborationId,
        version: input.version,
        status: 'UPLOADING',
        submittedAt: null,
        filesPurgedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
        approval: null,
        pieces: input.pieces.map((p) => ({
          id: `${id}-p${p.pieceIndex}`,
          draftVersionId: id,
          collaborationId: input.collaborationId,
          pieceIndex: p.pieceIndex,
          kind: p.kind,
          bodyText: p.bodyText,
          durationSec: p.durationSec,
          fileCode: null,
          createdAt: NOW,
          updatedAt: NOW,
          files: p.files.map((f, i) => ({
            id: `${id}-p${p.pieceIndex}-f${i}`,
            draftPieceId: `${id}-p${p.pieceIndex}`,
            ordinal: f.ordinal,
            path: f.path,
            contentType: f.contentType,
            sizeBytes: f.sizeBytes,
            createdAt: NOW,
          })),
        })),
      };
      state.rows.push(row);
      return Promise.resolve(row);
    },
  };
  const collaborations = {
    findById: (id: string) =>
      Promise.resolve(id === COLLAB ? collaboration() : null),
    lock: () => Promise.resolve(),
    advance: (
      _id: string,
      from: CollaborationStage,
      to: CollaborationStage,
    ) => {
      if (state.stage !== from || opts.advanceLoses === to) {
        return Promise.resolve(false);
      }
      state.stage = to;
      return Promise.resolve(true);
    },
    allowExtraRevision: (_id: string, expected: number) => {
      if (state.extra !== expected || state.stage !== 'REVIEWING') {
        return Promise.resolve(false);
      }
      state.extra += 1;
      return Promise.resolve(true);
    },
  };
  const creators = {
    getActor: () =>
      Promise.resolve({ userId: CREATOR, name: '하루 한 컵', photoPath: null }),
  };
  const brands = {
    getActor: () =>
      Promise.resolve({ userId: BRAND, name: '느린결', photoPath: null }),
  };
  const notifications = {
    notify: (input: Record<string, unknown>) => {
      state.notified.push(input);
      return opts.notifyFails
        ? Promise.reject(new Error('push down'))
        : Promise.resolve();
    },
  };
  const jobs = {
    schedule: (name: string, payload: unknown, runAt: Date, jobKey: string) => {
      if (opts.scheduleFails) return Promise.reject(new Error('redis down'));
      state.scheduled.push({ name, payload, runAt, jobKey });
      return Promise.resolve();
    },
    cancel: (jobKey: string) => {
      state.cancelled.push(jobKey);
      return Promise.resolve();
    },
  };
  const contracts = {
    concludedTerms: () =>
      Promise.resolve({
        version: 2,
        title: '손목 루틴',
        format: 'REELS',
        pieces: 1,
        revisionScope: opts.scope ?? 'DRAFT_1',
      }),
  };
  const guides = {
    pendingRevision: () => {
      state.pendingCalls += 1;
      const answer = opts.pendingRevision;
      if (Array.isArray(answer)) {
        return Promise.resolve(
          answer[Math.min(state.pendingCalls, answer.length) - 1],
        );
      }
      return Promise.resolve(!!answer);
    },
  };
  const service = new DraftsService(
    drafts as never,
    collaborations as never,
    contracts as never,
    guides as never,
    creators as never,
    brands as never,
    notifications as never,
    jobs,
    storage,
    clock,
    () => {
      state.codeDraws += 1;
      return (opts.random ?? (() => 0.5))();
    },
  );
  return { service, state, storage, clock };
}

async function refusal(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('거절돼야 해요.');
}

describe('DraftsService create/reissue/abandon/overview', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('refuses a draft before the guide review is requested', async () => {
    const t = build({ stage: 'CONTRACTED' });
    const error = await refusal(
      t.service.create(CREATOR, COLLAB, { pieces: REEL }),
    );
    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe('기획 방향을 브랜드에 먼저 검토 요청해 주세요.');
  });

  it('refuses a draft after approval', async () => {
    for (const stage of ['APPROVED', 'PUBLISHED', 'SETTLED'] as const) {
      const t = build({ stage });
      const error = await refusal(
        t.service.create(CREATOR, COLLAB, { pieces: REEL }),
      );
      expect(error.message).toBe('게시가 승인된 뒤에는 초안을 올릴 수 없어요.');
    }
  });

  it('refuses a draft while a direction revision is pending', async () => {
    const t = build({ pendingRevision: true });
    const error = await refusal(
      t.service.create(CREATOR, COLLAB, { pieces: REEL }),
    );
    expect(error.message).toBe(
      '기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.',
    );
  });

  it('answers 404 for strangers and store collaborations and 403 for the brand', async () => {
    const t = build();
    expect(
      (await refusal(t.service.create(STRANGER, COLLAB, { pieces: REEL })))
        .code,
    ).toBe('NOT_FOUND');
    expect(
      (await refusal(t.service.create(BRAND, COLLAB, { pieces: REEL }))).code,
    ).toBe('FORBIDDEN');
    expect(
      (await refusal(t.service.create(CREATOR, 'not-a-uuid', { pieces: REEL })))
        .code,
    ).toBe('NOT_FOUND');
    const store = build({ kind: 'STORE_OFFER' });
    expect(
      (await refusal(store.service.create(CREATOR, COLLAB, { pieces: REEL })))
        .code,
    ).toBe('NOT_FOUND');
  });

  it('creates v1 with one resumable token per file and server-made paths', async () => {
    const t = build();
    const made = await t.service.create(CREATOR, COLLAB, {
      pieces: [{ pieceIndex: 1, durationSec: 20, files: [VIDEO] }],
    });
    expect(made.version).toBe(1);
    expect(made.uploads).toHaveLength(1);
    expect(made.uploads[0].path).toMatch(
      new RegExp(`^${COLLAB}/v1/p1/1-[0-9a-f-]{36}\\.mp4$`),
    );
    expect(t.storage.resumableUploads).toEqual([
      {
        bucket: 'drafts',
        path: made.uploads[0].path,
        contentType: 'video/mp4',
      },
    ]);
    expect(made.uploads[0].expiresAt).toBe('2026-11-20T05:00:00.000Z');
    // 새 판본의 편은 협업 id를 판본에서 그대로 받는다.
    expect(t.state.rows[0].pieces[0].collaborationId).toBe(COLLAB);
  });

  it('rejects manifests that break the rules before touching the database', async () => {
    const t = build();
    const big = await refusal(
      t.service.create(CREATOR, COLLAB, {
        pieces: [
          {
            pieceIndex: 1,
            durationSec: 20,
            files: [{ contentType: 'video/mp4', sizeBytes: 314_572_801 }],
          },
        ],
      }),
    );
    expect(big.code).toBe('VALIDATION_FAILED');
    expect(big.message).toBe('300MB가 넘는 영상은 올릴 수 없어요.');
    expect(t.state.rows).toHaveLength(0);
  });

  it('replaces an abandoned upload without skipping a version number', async () => {
    const t = build({ uploading: true });
    const made = await t.service.create(CREATOR, COLLAB, { pieces: REEL });
    expect(made.version).toBe(1);
    expect(t.state.rows.filter((r) => r.status === 'ABANDONED')).toHaveLength(
      1,
    );
    expect(t.storage.removed).toEqual([
      { bucket: 'drafts', paths: t.state.abandonedPaths },
    ]);
  });

  it('numbers v2 after v1 for DRAFT_1 terms and refuses v2 for GUIDE_1 terms', async () => {
    const ok = build({ stage: 'REVIEWING', scope: 'DRAFT_1', submitted: 1 });
    expect(
      (await ok.service.create(CREATOR, COLLAB, { pieces: REEL })).version,
    ).toBe(2);
    const spent = build({ stage: 'REVIEWING', scope: 'GUIDE_1', submitted: 1 });
    const error = await refusal(
      spent.service.create(CREATOR, COLLAB, { pieces: REEL }),
    );
    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe(
      '합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.',
    );
  });

  it('adds the extra revisions the brand allowed', async () => {
    const t = build({
      stage: 'REVIEWING',
      scope: 'GUIDE_1',
      submitted: 1,
      extra: 1,
    });
    expect(
      (await t.service.create(CREATOR, COLLAB, { pieces: REEL })).version,
    ).toBe(2);
  });

  it('reissues tokens only for an uploading version owned by the creator', async () => {
    const t = build({ uploading: true });
    const draftId = t.state.rows[0].id;
    const again = await t.service.reissueTokens(CREATOR, draftId);
    expect(again.draftId).toBe(draftId);
    expect(again.uploads).toHaveLength(1);
    expect((await refusal(t.service.reissueTokens(BRAND, draftId))).code).toBe(
      'FORBIDDEN',
    );
    expect(
      (await refusal(t.service.reissueTokens(STRANGER, draftId))).code,
    ).toBe('NOT_FOUND');
    const done = build({ submitted: 1 });
    expect(
      (
        await refusal(
          done.service.reissueTokens(CREATOR, done.state.rows[0].id),
        )
      ).code,
    ).toBe('CONFLICT');
  });

  it('does not sign again a file that is already fully uploaded and lists it as uploaded', async () => {
    const t = build({ uploading: true });
    const row = t.state.rows[0];
    const file = row.pieces[0].files[0];
    t.storage.markUploaded(file.path, file.sizeBytes, file.contentType);
    const again = await t.service.reissueTokens(CREATOR, row.id);
    expect(again.uploads).toEqual([]);
    expect(again.uploadedFileIds).toEqual([file.id]);
    expect(t.storage.resumableUploads).toEqual([]);
  });

  it('still signs a file that is only partly uploaded (not visible in storage yet)', async () => {
    const t = build({ uploading: true });
    const again = await t.service.reissueTokens(CREATOR, t.state.rows[0].id);
    expect(again.uploads).toHaveLength(1);
    expect(again.uploadedFileIds).toEqual([]);
  });

  it('refuses with 409, not 500, when an object that differs from the declaration already exists', async () => {
    const big = build({ uploading: true });
    const bigFile = big.state.rows[0].pieces[0].files[0];
    big.storage.markUploaded(bigFile.path, 400_000_000, bigFile.contentType);
    const bigRefusal = await refusal(
      big.service.reissueTokens(CREATOR, big.state.rows[0].id),
    );
    expect(bigRefusal.code).toBe('CONFLICT');
    const other = build({ uploading: true });
    const file = other.state.rows[0].pieces[0].files[0];
    other.storage.markUploaded(file.path, file.sizeBytes, 'image/png');
    expect(
      (
        await refusal(
          other.service.reissueTokens(CREATOR, other.state.rows[0].id),
        )
      ).code,
    ).toBe('CONFLICT');
  });

  it('refuses to reissue tokens after approval or while a direction revision is pending, but still lets the creator abandon', async () => {
    const approved = build({ uploading: true });
    const approvedId = approved.state.rows[0].id;
    approved.state.stage = 'APPROVED';
    expect(
      (await refusal(approved.service.reissueTokens(CREATOR, approvedId)))
        .message,
    ).toBe('게시가 승인된 뒤에는 초안을 올릴 수 없어요.');
    expect(approved.storage.resumableUploads).toHaveLength(0);
    const pending = build({ uploading: true, pendingRevision: true });
    const pendingId = pending.state.rows[0].id;
    expect(
      (await refusal(pending.service.reissueTokens(CREATOR, pendingId)))
        .message,
    ).toBe('기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.');
    expect(pending.storage.resumableUploads).toHaveLength(0);
    // 버리는 길은 단계를 보지 않는다: 남은 파일을 치우는 길이라 막지 않는다.
    await pending.service.abandon(CREATOR, pendingId);
    expect(pending.state.rows[0].status).toBe('ABANDONED');
  });

  it('abandons an uploading version and removes its files once', async () => {
    const t = build({ uploading: true });
    const draftId = t.state.rows[0].id;
    await t.service.abandon(CREATOR, draftId);
    expect(t.state.rows[0].status).toBe('ABANDONED');
    expect(t.storage.removed).toHaveLength(1);
    expect((await refusal(t.service.abandon(CREATOR, draftId))).code).toBe(
      'CONFLICT',
    );
  });

  it('hides the uploading version from the brand in the overview', async () => {
    const t = build({
      submitted: 1,
      uploading: true,
      stage: 'REVIEWING',
      scope: 'DRAFT_2',
    });
    const creator = await t.service.overview(CREATOR, COLLAB);
    expect(creator.uploading).toEqual({
      draftId: t.state.rows[1].id,
      version: 2,
      createdAt: NOW.toISOString(),
    });
    expect(creator).toMatchObject({
      format: 'REELS',
      pieces: 1,
      maxVersions: 3,
      usedVersions: 1,
      exhausted: false,
      canUpload: true,
      canAllowExtra: false,
    });
    const brand = await t.service.overview(BRAND, COLLAB);
    expect(brand.uploading).toBeNull();
    expect(brand.canUpload).toBe(false);
    expect(brand.versions).toEqual([
      {
        id: t.state.rows[0].id,
        version: 1,
        submittedAt: NOW.toISOString(),
        approvedAt: null,
        fileCodes: ['A11'],
      },
    ]);
  });

  it('lets the brand allow an extra revision only when the allowance is used up', async () => {
    const t = build({ stage: 'REVIEWING', scope: 'GUIDE_1', submitted: 1 });
    const brand = await t.service.overview(BRAND, COLLAB);
    expect(brand).toMatchObject({
      exhausted: true,
      canUpload: false,
      canAllowExtra: true,
    });
  });
});

describe('DraftsService complete and read', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  // 올라가는 중인 판본의 파일을 저장소가 실제로 가진 것처럼 심고 그 판본의 id를 돌려준다.
  function uploadingOf(
    t: ReturnType<typeof build>,
    sizeBytes?: number,
  ): string {
    const row = t.state.rows.find((r) => r.status === 'UPLOADING')!;
    for (const p of row.pieces) {
      for (const f of p.files) {
        t.storage.markUploaded(f.path, sizeBytes ?? f.sizeBytes, f.contentType);
      }
    }
    return row.id;
  }

  it('refuses to complete while a file is missing, larger than declared or of another type', async () => {
    const missing = build({ uploading: true });
    const missingId = missing.state.rows[0].id;
    expect(
      (await refusal(missing.service.complete(CREATOR, missingId))).message,
    ).toBe('아직 다 올라가지 않았어요.');
    const big = build({ uploading: true });
    const bigId = uploadingOf(big, 400_000_000);
    expect((await refusal(big.service.complete(CREATOR, bigId))).code).toBe(
      'CONFLICT',
    );
    const other = build({ uploading: true });
    const otherId = uploadingOf(other);
    other.storage.markUploaded(
      other.state.rows[0].pieces[0].files[0].path,
      1,
      'image/png',
    );
    expect((await refusal(other.service.complete(CREATOR, otherId))).code).toBe(
      'CONFLICT',
    );
    for (const t of [missing, big, other]) {
      expect(t.state.rows[0].status).toBe('UPLOADING');
      expect(t.state.stage).toBe('GUIDED');
      expect(t.state.approvals).toEqual([]);
      expect(t.state.notified).toEqual([]);
    }
  });

  it('submits v1, numbers the pieces, moves GUIDED to REVIEWING, creates the approval row and notifies the brand', async () => {
    const t = build({ uploading: true });
    const id = uploadingOf(t);
    const model = await t.service.complete(CREATOR, id);
    expect(t.state.stage).toBe('REVIEWING');
    expect(t.state.approvals).toEqual([id]);
    expect(model).toMatchObject({
      id,
      collaborationId: COLLAB,
      version: 1,
      filesPurged: false,
      isLatest: true,
      comments: [],
      // 방금 제출한 판본은 최신이고 검토 중이라 크리에이터도 댓글을 달 수 있다. 승인은 브랜드만.
      canComment: true,
      canConfirmAd: true,
      canApprove: false,
      urlsExpireAt: '2026-11-20T04:00:00.000Z',
    });
    // 난수 0.5는 2400칸 중 1200번째인 N00이다.
    expect(model.pieces[0]).toMatchObject({
      fileCode: 'N00',
      kind: 'VIDEO',
      bodyText: null,
    });
    expect(model.pieces[0].video).toMatchObject({ durationSec: 20 });
    expect(t.state.notified).toEqual([
      expect.objectContaining({
        userId: BRAND,
        role: 'BRAND',
        kind: 'DRAFT_SUBMITTED',
        params: { version: 1 },
        target: { kind: 'DRAFT_REVIEW', id },
        dedupeKey: `draft-submitted:${id}`,
      }),
    ]);
    expect(t.state.scheduled).toEqual([
      {
        name: 'draft-brand-reminder',
        payload: { collaborationId: COLLAB, draftId: id },
        // 제출 11-20 12:00 KST, 3일 뒤 날짜(11-23)의 10:00 KST.
        runAt: new Date('2026-11-23T01:00:00.000Z'),
        jobKey: `draft-react:${id}`,
      },
    ]);
  });

  it('never reuses a file code and falls back to a free one when the draw is taken', async () => {
    const t = build({ stage: 'REVIEWING', scope: 'DRAFT_2', random: () => 0 });
    const codes: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      await t.service.create(CREATOR, COLLAB, { pieces: REEL });
      const id = uploadingOf(t);
      codes.push((await t.service.complete(CREATOR, id)).pieces[0].fileCode);
    }
    expect(codes).toEqual(['A00', 'A01', 'A02']);
    expect(t.state.stage).toBe('REVIEWING');
  });

  it('draws a new code and retries the whole submission after a unique violation', async () => {
    const t = build({ uploading: true, uniqueViolations: 1 });
    const id = uploadingOf(t);
    const model = await t.service.complete(CREATOR, id);
    expect(model.pieces[0].fileCode).toBe('N00');
    expect(t.state.codeDraws).toBe(2);
    expect(t.state.rows[0].status).toBe('SUBMITTED');
    expect(t.state.approvals).toEqual([id]);
    expect(t.state.notified).toHaveLength(1);
  });

  it('gives up after three unique violations without leaving a half submission', async () => {
    const t = build({ uploading: true, uniqueViolations: 3 });
    const id = uploadingOf(t);
    await expect(t.service.complete(CREATOR, id)).rejects.toBeInstanceOf(
      Prisma.PrismaClientKnownRequestError,
    );
    expect(t.state.rows[0].status).toBe('UPLOADING');
    expect(t.state.stage).toBe('GUIDED');
    expect(t.state.approvals).toEqual([]);
  });

  it('completes only once when it is asked twice', async () => {
    const t = build({ uploading: true });
    const id = uploadingOf(t);
    await t.service.complete(CREATOR, id);
    expect((await refusal(t.service.complete(CREATOR, id))).code).toBe(
      'CONFLICT',
    );
    expect(t.state.approvals).toEqual([id]);
    expect(t.state.notified).toHaveLength(1);
  });

  it('refuses to complete after approval, with a pending direction revision, or past the allowance', async () => {
    const approved = build({ uploading: true, stage: 'GUIDED' });
    const approvedId = uploadingOf(approved);
    approved.state.stage = 'APPROVED';
    expect(
      (await refusal(approved.service.complete(CREATOR, approvedId))).message,
    ).toBe('게시가 승인된 뒤에는 초안을 올릴 수 없어요.');
    const pending = build({ uploading: true, pendingRevision: true });
    const pendingId = uploadingOf(pending);
    expect(
      (await refusal(pending.service.complete(CREATOR, pendingId))).message,
    ).toBe('기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.');
    expect(pending.state.rows[0].status).toBe('UPLOADING');
    const spent = build({
      uploading: true,
      submitted: 1,
      stage: 'REVIEWING',
      scope: 'GUIDE_1',
    });
    const spentId = uploadingOf(spent);
    expect(
      (await refusal(spent.service.complete(CREATOR, spentId))).message,
    ).toBe(
      '합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.',
    );
    expect(spent.state.rows[1].status).toBe('UPLOADING');
    expect(spent.state.approvals).toEqual([]);
  });

  it('stops a completion when the pending revision shows up only on the check after advance', async () => {
    // 첫 확인은 통과하고 단계를 건드린 뒤의 두 번째 확인에서 걸린다: 방향 수정 요청과의 경합이다.
    const t = build({ uploading: true, pendingRevision: [false, true] });
    const id = uploadingOf(t);
    expect((await refusal(t.service.complete(CREATOR, id))).message).toBe(
      '기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.',
    );
    expect(t.state.pendingCalls).toBe(2);
    expect(t.state.rows[0].status).toBe('UPLOADING');
    expect(t.state.stage).toBe('GUIDED');
    expect(t.state.approvals).toEqual([]);
    expect(t.state.notified).toHaveLength(0);
  });

  it('still cancels the previous reaction jobs when registering the new one fails', async () => {
    const t = build({
      stage: 'REVIEWING',
      scope: 'DRAFT_1',
      submitted: 1,
      scheduleFails: true,
    });
    const v1 = t.state.rows[0].id;
    await t.service.create(CREATOR, COLLAB, { pieces: REEL });
    await t.service.complete(CREATOR, uploadingOf(t));
    expect(t.state.cancelled).toEqual([`draft-react:${v1}`]);
    expect(t.state.scheduled).toEqual([]);
  });

  it('answers 403 to the brand and 404 to a stranger on complete', async () => {
    const t = build({ uploading: true });
    const id = uploadingOf(t);
    expect((await refusal(t.service.complete(BRAND, id))).code).toBe(
      'FORBIDDEN',
    );
    expect((await refusal(t.service.complete(STRANGER, id))).code).toBe(
      'NOT_FOUND',
    );
    expect((await refusal(t.service.complete(CREATOR, 'nope'))).code).toBe(
      'NOT_FOUND',
    );
  });

  it('keeps the submission when the notification or the job cannot be sent', async () => {
    const t = build({
      uploading: true,
      notifyFails: true,
      scheduleFails: true,
    });
    const id = uploadingOf(t);
    const model = await t.service.complete(CREATOR, id);
    expect(model.id).toBe(id);
    expect(t.state.rows[0].status).toBe('SUBMITTED');
  });

  it('cancels the reaction job of the previous version when v2 is submitted', async () => {
    const t = build({ stage: 'REVIEWING', scope: 'DRAFT_1', submitted: 1 });
    const v1 = t.state.rows[0].id;
    await t.service.create(CREATOR, COLLAB, { pieces: REEL });
    const v2 = uploadingOf(t);
    await t.service.complete(CREATOR, v2);
    expect(t.state.cancelled).toEqual([`draft-react:${v1}`]);
    expect(t.state.scheduled.map((j) => j.jobKey)).toEqual([
      `draft-react:${v2}`,
    ]);
  });

  it('signs for one hour only for the two parties and only for submitted versions', async () => {
    const t = build({
      submitted: 1,
      uploading: true,
      stage: 'REVIEWING',
      scope: 'DRAFT_2',
    });
    const submittedId = t.state.rows[0].id;
    const uploadingId = t.state.rows[1].id;
    expect(
      (await refusal(t.service.getVersion(STRANGER, submittedId))).code,
    ).toBe('NOT_FOUND');
    expect(t.storage.issuedReadUrls).toHaveLength(0);
    const model = await t.service.getVersion(BRAND, submittedId);
    expect(t.storage.issuedReadUrls).toHaveLength(1);
    expect(t.storage.issuedReadUrls[0]).toMatchObject({
      bucket: 'drafts',
      ttlSec: 3600,
    });
    expect(model.urlsExpireAt).toBe('2026-11-20T04:00:00.000Z');
    expect(model.pieces[0].video?.url).toContain('/v1/p1/1-old.mp4');
    expect(model.isLatest).toBe(true);
    expect((await refusal(t.service.getVersion(BRAND, uploadingId))).code).toBe(
      'NOT_FOUND',
    );
    expect(
      (await refusal(t.service.getVersion(CREATOR, uploadingId))).code,
    ).toBe('NOT_FOUND');
  });

  it('returns null urls for purged files but keeps the file code', async () => {
    const t = build({ submitted: 1, stage: 'REVIEWING' });
    t.state.rows[0].filesPurgedAt = NOW;
    const model = await t.service.getVersion(CREATOR, t.state.rows[0].id);
    expect(model.filesPurged).toBe(true);
    expect(model.urlsExpireAt).toBeNull();
    expect(model.pieces[0]).toMatchObject({
      fileCode: 'A11',
      video: { url: null, durationSec: 20 },
    });
    expect(t.storage.issuedReadUrls).toHaveLength(0);
  });
});

describe('DraftsService comments, ad disclosure and the review view', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  const reviewing = (over: Parameters<typeof build>[0] = {}) =>
    build({ stage: 'REVIEWING', scope: 'DRAFT_1', submitted: 1, ...over });
  const at = (seconds: number, text = '로고가 잘 보이게') => ({
    pieceIndex: 1,
    positionKind: 'SECOND' as const,
    position: seconds,
    text,
  });

  it('lets both parties comment and lists the comments by piece, position and time with mine marked', async () => {
    const t = reviewing();
    const draftId = t.state.rows[0].id;
    const brand = await t.service.comment(BRAND, draftId, at(9, '  끝 컷  '));
    const creator = await t.service.comment(CREATOR, draftId, at(3));
    expect(brand).toMatchObject({
      pieceIndex: 1,
      positionKind: 'SECOND',
      position: 9,
      authorRole: 'COMMISSIONER',
      authorName: '느린결',
      mine: true,
      text: '끝 컷',
    });
    expect(creator).toMatchObject({
      authorRole: 'CREATOR',
      authorName: '하루 한 컵',
      mine: true,
    });
    const seen = await t.service.getVersion(CREATOR, draftId);
    expect(seen.comments.map((c) => [c.position, c.mine])).toEqual([
      [3, true],
      [9, false],
    ]);
    const other = await t.service.getVersion(BRAND, draftId);
    expect(other.comments.map((c) => c.mine)).toEqual([false, true]);
  });

  it('notifies the other party with the anchor and records the brand activity only for the brand', async () => {
    const t = reviewing();
    const draftId = t.state.rows[0].id;
    const comment = await t.service.comment(BRAND, draftId, at(12));
    expect(t.state.notified).toEqual([
      {
        userId: CREATOR,
        role: 'CREATOR',
        kind: 'DRAFT_COMMENTED',
        params: { where: '0:12 구간' },
        target: { kind: 'DRAFT_REVIEW', id: draftId },
        dedupeKey: `draft-comment:${comment.id}`,
      },
    ]);
    expect(t.state.rows[0].approval?.lastBrandActivityAt).toEqual(NOW);
    const quiet = reviewing();
    await quiet.service.comment(CREATOR, quiet.state.rows[0].id, at(1));
    expect(quiet.state.rows[0].approval?.lastBrandActivityAt).toBeNull();
    expect(quiet.state.notified[0]).toMatchObject({
      userId: BRAND,
      role: 'BRAND',
    });
  });

  it('rejects empty, 301 character and out of range comments and stores nothing', async () => {
    const t = reviewing();
    const draftId = t.state.rows[0].id;
    await t.service.comment(CREATOR, draftId, at(1, 'a'.repeat(300)));
    for (const bad of [
      at(1, 'a'.repeat(301)),
      at(1, '   '),
      at(21),
      at(-1),
      { ...at(1), pieceIndex: 2 },
      { pieceIndex: 1, positionKind: 'IMAGE' as const, position: 1, text: 'x' },
      { pieceIndex: 1, positionKind: 'BODY' as const, text: 'x' },
    ]) {
      expect(
        (await refusal(t.service.comment(CREATOR, draftId, bad))).code,
      ).toBe('VALIDATION_FAILED');
    }
    expect(t.state.comments).toHaveLength(1);
  });

  it('rejects control characters such as NUL with 400 but keeps line breaks and tabs', async () => {
    const t = reviewing();
    const draftId = t.state.rows[0].id;
    // NUL은 Postgres text에 들어가지 않아 500이 되므로 서비스에서 먼저 400으로 막는다.
    for (const bad of ['끝\u0000 컷', '\u0007벨', '지움\u007f']) {
      expect(
        (await refusal(t.service.comment(CREATOR, draftId, at(1, bad)))).code,
      ).toBe('VALIDATION_FAILED');
    }
    expect(t.state.comments).toHaveLength(0);
    await t.service.comment(CREATOR, draftId, at(1, '첫 줄\n둘째\t줄\r\n셋째'));
    expect(t.state.comments).toHaveLength(1);
  });

  it('counts the 300 characters by code points so a plain emoji is one', async () => {
    const t = reviewing();
    await t.service.comment(
      CREATOR,
      t.state.rows[0].id,
      at(1, '😀'.repeat(300)),
    );
    expect(t.state.comments).toHaveLength(1);
  });

  it('places card news comments on an image number and blog comments on the body or a photo', async () => {
    const cards = reviewing();
    const cardDraft = cards.state.rows[0];
    cardDraft.pieces[0].kind = 'IMAGES';
    cardDraft.pieces[0].durationSec = null;
    cardDraft.pieces[0].files.push({
      ...cardDraft.pieces[0].files[0],
      id: 'f2',
      ordinal: 2,
      path: 'p2',
    });
    const image = (n: number) => ({
      pieceIndex: 1,
      positionKind: 'IMAGE' as const,
      position: n,
      text: '색이 달라요',
    });
    await cards.service.comment(CREATOR, cardDraft.id, image(2));
    expect(cards.state.notified[0].params).toEqual({ where: '2번째 장' });
    expect(
      (await refusal(cards.service.comment(CREATOR, cardDraft.id, image(3))))
        .code,
    ).toBe('VALIDATION_FAILED');

    const blog = reviewing();
    const blogDraft = blog.state.rows[0];
    blogDraft.pieces[0].kind = 'BLOG';
    blogDraft.pieces[0].durationSec = null;
    await blog.service.comment(BRAND, blogDraft.id, {
      pieceIndex: 1,
      positionKind: 'BODY',
      text: '첫 문단이 길어요',
    });
    expect(blog.state.notified[0].params).toEqual({ where: '본문' });
    await blog.service.comment(BRAND, blogDraft.id, { ...image(1) });
    expect(blog.state.notified[1].params).toEqual({ where: '1번째 사진' });
  });

  it('refuses comments on an older version, after approval and on a version that was never submitted', async () => {
    const t = reviewing({ submitted: 2 });
    const [v1, v2] = t.state.rows;
    expect((await refusal(t.service.comment(CREATOR, v1.id, at(1)))).code).toBe(
      'CONFLICT',
    );
    await t.service.comment(CREATOR, v2.id, at(1));
    t.state.stage = 'APPROVED';
    expect((await refusal(t.service.comment(CREATOR, v2.id, at(1)))).code).toBe(
      'CONFLICT',
    );
    const uploading = build({
      stage: 'REVIEWING',
      scope: 'DRAFT_2',
      submitted: 1,
      uploading: true,
    });
    expect(
      (
        await refusal(
          uploading.service.comment(CREATOR, uploading.state.rows[1].id, at(1)),
        )
      ).code,
    ).toBe('NOT_FOUND');
  });

  it('answers 404 to strangers and store collaborations and never notifies', async () => {
    const t = reviewing();
    expect(
      (await refusal(t.service.comment(STRANGER, t.state.rows[0].id, at(1))))
        .code,
    ).toBe('NOT_FOUND');
    expect(
      (await refusal(t.service.comment(CREATOR, 'not-a-uuid', at(1)))).code,
    ).toBe('NOT_FOUND');
    const store = reviewing({ kind: 'STORE_OFFER' });
    expect(
      (
        await refusal(
          store.service.comment(CREATOR, store.state.rows[0].id, at(1)),
        )
      ).code,
    ).toBe('NOT_FOUND');
    expect(t.state.notified).toHaveLength(0);
    expect(t.state.comments).toHaveLength(0);
  });

  it('keeps the comment when the notification cannot be sent and logs no comment text', async () => {
    const t = reviewing({ notifyFails: true });
    const comment = await t.service.comment(
      CREATOR,
      t.state.rows[0].id,
      at(2, '비밀 문구 시험'),
    );
    expect(comment.text).toBe('비밀 문구 시험');
    expect(t.state.comments).toHaveLength(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('비밀 문구 시험');
  });

  it('sets and clears only my own ad disclosure and records brand activity for the brand', async () => {
    const t = reviewing();
    const draftId = t.state.rows[0].id;
    const first = await t.service.setAdDisclosure(CREATOR, draftId, true);
    expect(first.approval).toMatchObject({
      creatorAdConfirmed: true,
      brandAdConfirmed: false,
    });
    expect(t.state.rows[0].approval?.lastBrandActivityAt).toBeNull();
    const second = await t.service.setAdDisclosure(BRAND, draftId, true);
    expect(second.approval).toMatchObject({
      creatorAdConfirmed: true,
      brandAdConfirmed: true,
    });
    expect(t.state.rows[0].approval?.lastBrandActivityAt).toEqual(NOW);
    const cleared = await t.service.setAdDisclosure(CREATOR, draftId, false);
    expect(cleared.approval).toMatchObject({
      creatorAdConfirmed: false,
      brandAdConfirmed: true,
    });
  });

  it('refuses to change the ad disclosure of an older version or after approval and keeps it per version', async () => {
    const t = reviewing({ submitted: 2 });
    const [v1, v2] = t.state.rows;
    expect(
      (await refusal(t.service.setAdDisclosure(CREATOR, v1.id, true))).code,
    ).toBe('CONFLICT');
    await t.service.setAdDisclosure(CREATOR, v2.id, true);
    // v1의 확인은 v2로 넘어오지 않는다: 확인은 판본마다 따로다.
    expect(v1.approval?.creatorAdConfirmedAt).toBeNull();
    t.state.stage = 'APPROVED';
    expect(
      (await refusal(t.service.setAdDisclosure(BRAND, v2.id, true))).code,
    ).toBe('CONFLICT');
    expect(
      (await refusal(t.service.setAdDisclosure(STRANGER, v2.id, true))).code,
    ).toBe('NOT_FOUND');
  });

  it('fills the buttons of the review view for each party', async () => {
    const t = reviewing({ submitted: 2 });
    const [v1, v2] = t.state.rows;
    const flags = (m: Awaited<ReturnType<typeof t.service.getVersion>>) => [
      m.canComment,
      m.canConfirmAd,
      m.canApprove,
    ];
    expect(flags(await t.service.getVersion(CREATOR, v2.id))).toEqual([
      true,
      true,
      false,
    ]);
    expect(flags(await t.service.getVersion(BRAND, v2.id))).toEqual([
      true,
      true,
      false,
    ]);
    // 이전 판본은 읽기만 된다.
    expect(flags(await t.service.getVersion(BRAND, v1.id))).toEqual([
      false,
      false,
      false,
    ]);
    await t.service.setAdDisclosure(CREATOR, v2.id, true);
    await t.service.setAdDisclosure(BRAND, v2.id, true);
    // 승인 버튼은 브랜드에게만, 양쪽이 확인한 뒤에만 눌린다.
    expect(flags(await t.service.getVersion(BRAND, v2.id))).toEqual([
      true,
      true,
      true,
    ]);
    expect(flags(await t.service.getVersion(CREATOR, v2.id))).toEqual([
      true,
      true,
      false,
    ]);
    t.state.stage = 'APPROVED';
    expect(flags(await t.service.getVersion(BRAND, v2.id))).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('keeps the comments on a purged version while the file addresses are null', async () => {
    const t = reviewing();
    const draftId = t.state.rows[0].id;
    await t.service.comment(CREATOR, draftId, at(5));
    t.state.rows[0].filesPurgedAt = NOW;
    t.storage.issuedReadUrls.length = 0;
    const model = await t.service.getVersion(BRAND, draftId);
    expect(model.filesPurged).toBe(true);
    expect(model.pieces[0].video?.url).toBeNull();
    expect(model.comments).toHaveLength(1);
    expect(t.storage.issuedReadUrls).toHaveLength(0);
  });
});

describe('DraftsService approve and allow-extra', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  const reviewing = (over: Parameters<typeof build>[0] = {}) =>
    build({ stage: 'REVIEWING', scope: 'DRAFT_1', submitted: 1, ...over });
  const confirmBoth = async (t: ReturnType<typeof build>, draftId: string) => {
    await t.service.setAdDisclosure(CREATOR, draftId, true);
    await t.service.setAdDisclosure(BRAND, draftId, true);
  };

  it('approves a version once both sides confirmed, records its file codes and notifies the creator', async () => {
    const t = reviewing();
    const draft = t.state.rows[0];
    await confirmBoth(t, draft.id);
    t.state.notified.length = 0;
    const model = await t.service.approve(BRAND, draft.id, 1);
    expect(t.state.stage).toBe('APPROVED');
    expect(draft.approval).toMatchObject({
      approvedAt: NOW,
      approvedFileCodes: ['A11'],
    });
    expect(model.approval).toMatchObject({
      approvedAt: NOW.toISOString(),
      approvedFileCodes: ['A11'],
    });
    expect(model).toMatchObject({
      canComment: false,
      canConfirmAd: false,
      canApprove: false,
    });
    expect(t.state.cancelled).toEqual([`draft-react:${draft.id}`]);
    expect(t.state.notified).toEqual([
      {
        userId: CREATOR,
        role: 'CREATOR',
        kind: 'DRAFT_APPROVED',
        params: { version: 1 },
        target: { kind: 'DRAFT_REVIEW', id: draft.id },
        dedupeKey: `draft-approved:${draft.id}`,
      },
    ]);
  });

  it('refuses approval until both sides confirmed and changes nothing', async () => {
    const t = reviewing();
    const draft = t.state.rows[0];
    await t.service.setAdDisclosure(BRAND, draft.id, true);
    const refused = await refusal(t.service.approve(BRAND, draft.id, 1));
    expect(refused).toMatchObject({
      code: 'CONFLICT',
      message: '양쪽이 광고 표시를 확인해야 게시를 승인할 수 있어요.',
    });
    expect(t.state.stage).toBe('REVIEWING');
    expect(draft.approval?.approvedAt).toBeNull();
    expect(t.state.cancelled).toEqual([]);
    expect(t.state.notified).toEqual([]);
  });

  it('refuses an older version with STALE_VERSION naming the latest one', async () => {
    const t = reviewing({ submitted: 2 });
    const [v1, v2] = t.state.rows;
    await confirmBoth(t, v2.id);
    v1.approval!.creatorAdConfirmedAt = NOW;
    v1.approval!.brandAdConfirmedAt = NOW;
    const refused = await refusal(t.service.approve(BRAND, v1.id, 1));
    expect(refused).toMatchObject({
      code: 'STALE_VERSION',
      message: '이전 판본이라 승인할 수 없어요',
      details: { latestVersion: 2, latestDraftId: v2.id },
    });
    expect(t.state.stage).toBe('REVIEWING');
  });

  it('rejects a version number that does not match the draft with 400', async () => {
    const t = reviewing();
    const draft = t.state.rows[0];
    await confirmBoth(t, draft.id);
    expect((await refusal(t.service.approve(BRAND, draft.id, 2))).code).toBe(
      'VALIDATION_FAILED',
    );
    expect(t.state.stage).toBe('REVIEWING');
  });

  it('tells a brand viewing an older version that the post is already approved once a newer version was approved', async () => {
    // 최신 판본이 승인된 뒤 옛 판본 화면의 승인은 STALE_VERSION이 아니라 "이미 승인" 문구다.
    // 단계 검사가 최신 여부 검사보다 먼저이고, 앱은 이 409를 받으면 판본·현황을 다시 읽는다.
    const t = reviewing({ submitted: 2 });
    const [v1, v2] = t.state.rows;
    await confirmBoth(t, v2.id);
    await t.service.approve(BRAND, v2.id, 2);
    v1.approval!.creatorAdConfirmedAt = NOW;
    v1.approval!.brandAdConfirmedAt = NOW;
    expect(await refusal(t.service.approve(BRAND, v1.id, 1))).toMatchObject({
      code: 'CONFLICT',
      message: '이미 게시를 승인했어요.',
    });
  });

  it('answers 403 to the creator, 404 to strangers and store collaborations, and 409 once approved', async () => {
    const t = reviewing();
    const draft = t.state.rows[0];
    await confirmBoth(t, draft.id);
    expect((await refusal(t.service.approve(CREATOR, draft.id, 1))).code).toBe(
      'FORBIDDEN',
    );
    expect((await refusal(t.service.approve(STRANGER, draft.id, 1))).code).toBe(
      'NOT_FOUND',
    );
    const store = reviewing({ kind: 'STORE_OFFER' });
    expect(
      (await refusal(store.service.approve(BRAND, store.state.rows[0].id, 1)))
        .code,
    ).toBe('NOT_FOUND');
    await t.service.approve(BRAND, draft.id, 1);
    expect((await refusal(t.service.approve(BRAND, draft.id, 1))).code).toBe(
      'CONFLICT',
    );
  });

  it('rolls the approval back when the stage change loses to another request', async () => {
    const t = reviewing({ advanceLoses: 'APPROVED' });
    const draft = t.state.rows[0];
    await confirmBoth(t, draft.id);
    t.state.notified.length = 0;
    expect((await refusal(t.service.approve(BRAND, draft.id, 1))).code).toBe(
      'CONFLICT',
    );
    // 되돌린 뒤의 행은 새 객체라, 처음 잡아 둔 draft가 아니라 상태에서 다시 읽는다.
    expect(t.state.rows[0].approval?.approvedAt).toBeNull();
    expect(t.state.rows[0].approval?.approvedFileCodes).toEqual([]);
    expect(t.state.stage).toBe('REVIEWING');
    expect(t.state.cancelled).toEqual([]);
    expect(t.state.notified).toEqual([]);
  });

  it('keeps the approval when the push or the job cancel fails and logs nothing sensitive', async () => {
    const t = reviewing({ notifyFails: true });
    const draft = t.state.rows[0];
    await confirmBoth(t, draft.id);
    const model = await t.service.approve(BRAND, draft.id, 1);
    expect(model.approval.approvedAt).toBe(NOW.toISOString());
    expect(t.state.stage).toBe('APPROVED');
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/https?:|token/i);
  });

  it('allows one more revision only for the brand when the allowance is used up', async () => {
    const t = reviewing({ scope: 'GUIDE_1' });
    const draft = t.state.rows[0];
    t.state.notified.length = 0;
    const overview = await t.service.allowExtra(BRAND, COLLAB);
    expect(t.state.extra).toBe(1);
    expect(overview).toMatchObject({
      maxVersions: 2,
      exhausted: false,
      canAllowExtra: false,
    });
    expect(draft.approval?.lastBrandActivityAt).toEqual(NOW);
    expect(t.state.notified).toEqual([
      {
        userId: CREATOR,
        role: 'CREATOR',
        kind: 'DRAFT_EXTRA_ALLOWED',
        actor: { userId: BRAND, name: '느린결', photoPath: null },
        target: { kind: 'DRAFT_REVIEW', id: draft.id },
        dedupeKey: `draft-extra:${COLLAB}:1`,
      },
    ]);
    // 방금 하나 늘었으니 다시 누르면 아직 횟수가 남아 있다.
    expect((await refusal(t.service.allowExtra(BRAND, COLLAB))).code).toBe(
      'CONFLICT',
    );
    expect(t.state.extra).toBe(1);
  });

  it('refuses allow-extra before the allowance is used up, outside REVIEWING, from the creator and from strangers', async () => {
    const early = reviewing({ scope: 'DRAFT_2' });
    expect(
      (await refusal(early.service.allowExtra(BRAND, COLLAB))).message,
    ).toBe('아직 올릴 수 있는 횟수가 남아 있어요.');
    const guided = build({ stage: 'GUIDED', scope: 'GUIDE_1' });
    expect((await refusal(guided.service.allowExtra(BRAND, COLLAB))).code).toBe(
      'CONFLICT',
    );
    const t = reviewing({ scope: 'GUIDE_1' });
    expect((await refusal(t.service.allowExtra(CREATOR, COLLAB))).code).toBe(
      'FORBIDDEN',
    );
    expect((await refusal(t.service.allowExtra(STRANGER, COLLAB))).code).toBe(
      'NOT_FOUND',
    );
    const store = reviewing({ scope: 'GUIDE_1', kind: 'STORE_OFFER' });
    expect((await refusal(store.service.allowExtra(BRAND, COLLAB))).code).toBe(
      'NOT_FOUND',
    );
    expect(t.state.extra).toBe(0);
    expect(t.state.notified).toEqual([]);
  });

  it('skips the extra-allowed push when there is no submitted version to open', async () => {
    // 제출된 판본이 없으면 열 화면이 없다. 협업 id를 판본 id인 척 싣지 않고 알림을 건너뛴다.
    const t = reviewing({ scope: 'GUIDE_1' });
    t.state.notified.length = 0;
    const service = t.service as unknown as {
      notifyExtraAllowed: (
        collaboration: Collaboration,
        latestDraftId: string | undefined,
        allowed: number,
      ) => Promise<void>;
    };
    await service.notifyExtraAllowed(
      {
        id: COLLAB,
        creatorId: CREATOR,
        commissionerId: BRAND,
      } as Collaboration,
      undefined,
      1,
    );
    expect(t.state.notified).toEqual([]);
  });

  it('registers the brand reminder again for the latest submitted version only, never earlier than now', async () => {
    const t = reviewing({ submitted: 2 });
    const [v1, v2] = t.state.rows;
    t.state.scheduled.length = 0;
    await t.service.rescheduleBrandReminder(COLLAB);
    // 제출(NOW) 3일 뒤 날짜의 한국 10:00. 이미 지났다면 지금으로 올린다.
    const runAt = new Date(
      Math.max(NOW.getTime(), draftBrandReminderRunAt(NOW).getTime()),
    );
    expect(t.state.scheduled).toEqual([
      {
        name: 'draft-brand-reminder',
        payload: { collaborationId: COLLAB, draftId: v2.id },
        runAt,
        jobKey: `draft-react:${v2.id}`,
      },
    ]);
    expect(t.state.scheduled.some((j) => j.jobKey.includes(v1.id))).toBe(false);
  });

  it('registers nothing when no version was submitted', async () => {
    const t = build({ stage: 'REVIEWING' });
    await t.service.rescheduleBrandReminder(COLLAB);
    expect(t.state.scheduled).toEqual([]);
  });

  it('lets only one of two simultaneous allow-extra requests through', async () => {
    const t = reviewing({ scope: 'GUIDE_1' });
    const results = await Promise.allSettled([
      t.service.allowExtra(BRAND, COLLAB),
      t.service.allowExtra(BRAND, COLLAB),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(t.state.extra).toBe(1);
  });
});

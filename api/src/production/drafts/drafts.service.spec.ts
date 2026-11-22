import { Logger } from '@nestjs/common';
import { Collaboration, CollaborationStage } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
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
    pendingRevision?: boolean;
    submitted?: number;
    uploading?: boolean;
  } = {},
) {
  const clock = new FakeClock(NOW);
  const storage = new FakeStoragePort(clock);
  const state = {
    stage: opts.stage ?? 'GUIDED',
    rows: [] as DraftWithParts[],
    abandonedPaths: [] as string[],
    nextId: 1,
  };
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
      approval: null,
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
      extraRevisionsAllowed: opts.extra ?? 0,
    }) as Collaboration;
  const drafts = {
    transaction: (run: (tx: object) => Promise<unknown>) => run({}),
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
    pendingRevision: () => Promise.resolve(!!opts.pendingRevision),
  };
  const service = new DraftsService(
    drafts as never,
    collaborations as never,
    contracts as never,
    guides as never,
    storage,
    clock,
    () => 0.5,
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

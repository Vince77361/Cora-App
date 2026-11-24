import { Logger } from '@nestjs/common';
import {
  Collaboration,
  CollaborationStage,
  ProductionGuide,
} from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import { ContentDraftUnavailableError } from '../../integrations/content-draft/content-draft.port';
import { GuidesService } from './guides.service';

const NOW = new Date('2026-11-11T03:00:00.000Z');
const BRAND = 'brand-1';
const CREATOR = 'creator-1';
const COLLAB = '00000000-0000-4000-8000-0000000000c1';

function build(
  opts: {
    stage?: CollaborationStage;
    kind?: Collaboration['kind'];
    row?: Partial<ProductionGuide> | null;
    scope?: 'NONE' | 'GUIDE_1' | 'DRAFT_1' | 'DRAFT_2';
    generate?: () => Promise<string[]>;
    concluded?: boolean;
    notifyFails?: boolean;
    advance?: boolean;
    share?: boolean;
    submittedDraft?: boolean;
  } = {},
) {
  const state: { stage: CollaborationStage; row: ProductionGuide | null } = {
    stage: opts.stage ?? 'CONTRACTED',
    row:
      opts.row === null || opts.row === undefined
        ? null
        : {
            id: 'g1',
            collaborationId: COLLAB,
            termsVersion: 2,
            brandDecides: [],
            creatorDecides: [],
            scenes: [],
            sharedScenes: [],
            draftSavedAt: null,
            sharedAt: null,
            shareCount: 0,
            revisionRequestedAt: null,
            createdAt: NOW,
            updatedAt: NOW,
            ...opts.row,
          },
  };
  const calls: string[] = [];
  const notified: Record<string, unknown>[] = [];
  let generated = 0;
  const generatedInputs: Record<string, unknown>[] = [];
  const repository = {
    find: () => Promise.resolve(state.row),
    createIfAbsent: (data: Partial<ProductionGuide>) => {
      calls.push('create');
      state.row ??= {
        id: 'g1',
        draftSavedAt: null,
        sharedAt: null,
        shareCount: 0,
        revisionRequestedAt: null,
        sharedScenes: [],
        createdAt: NOW,
        updatedAt: NOW,
        ...data,
      } as ProductionGuide;
      return Promise.resolve();
    },
    saveDraft: (_id: string, expected: number, scenes: string[], now: Date) => {
      calls.push(`saveDraft:${expected}`);
      if (!state.row || state.row.shareCount !== expected) {
        return Promise.resolve(false);
      }
      state.row = { ...state.row, scenes, draftSavedAt: now };
      return Promise.resolve(true);
    },
    share: (_id: string, expected: number, scenes: string[], now: Date) => {
      calls.push(`share:${expected}`);
      if (
        opts.share === false ||
        !state.row ||
        state.row.shareCount !== expected
      ) {
        return Promise.resolve(false);
      }
      state.row = {
        ...state.row,
        scenes,
        sharedScenes: scenes,
        sharedAt: now,
        shareCount: expected + 1,
      };
      return Promise.resolve(true);
    },
    markRevisionRequested: (_id: string, now: Date) => {
      calls.push('revision');
      if (!state.row) return Promise.resolve(false);
      state.row = { ...state.row, revisionRequestedAt: now };
      return Promise.resolve(true);
    },
    hasSubmittedDraft: () => Promise.resolve(opts.submittedDraft ?? false),
    transaction: (run: (tx: object) => Promise<unknown>) => run({}),
  };
  const collaborations = {
    findById: () =>
      Promise.resolve({
        id: COLLAB,
        kind: opts.kind ?? 'BRAND_CONTRACT',
        stage: state.stage,
        commissionerId: BRAND,
        creatorId: CREATOR,
        campaignId: 'camp-1',
      } as Collaboration),
    advance: (_id: string, from: string, to: string) => {
      calls.push(`advance:${from}>${to}`);
      if (opts.advance === false) return Promise.resolve(false);
      state.stage = to as CollaborationStage;
      return Promise.resolve(true);
    },
  };
  const service = new GuidesService(
    repository as never,
    collaborations as never,
    {
      concludedTerms: () =>
        Promise.resolve(
          opts.concluded === false
            ? null
            : {
                version: 2,
                title: '손목 루틴',
                format: 'REELS',
                revisionScope: opts.scope ?? 'GUIDE_1',
              },
        ),
    } as never,
    {
      getById: () => Promise.resolve({ mustInclude: ['로고가 보이게'] }),
    } as never,
    { find: () => Promise.resolve(null) } as never,
    {
      getActor: () =>
        Promise.resolve({ userId: BRAND, name: '느린결', photoPath: null }),
    } as never,
    {
      getActor: () =>
        Promise.resolve({
          userId: CREATOR,
          name: '하루 한 컵',
          photoPath: null,
        }),
    } as never,
    {
      generateGuideScenes: (input: Record<string, unknown>) => {
        generated += 1;
        generatedInputs.push(input);
        return (
          opts.generate ?? (() => Promise.resolve(['세안', '옷', '착용']))
        )();
      },
    } as never,
    {
      notify: (input: Record<string, unknown>) => {
        notified.push(input);
        return opts.notifyFails
          ? Promise.reject(new Error('push down'))
          : Promise.resolve();
      },
    } as never,
    { now: () => NOW },
  );
  return {
    service,
    state,
    calls,
    notified,
    generated: () => generated,
    generatedInputs,
  };
}

describe('GuidesService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('does not create a row or call the generator when the brand reads', async () => {
    const t = build();
    const model = await t.service.get(BRAND, COLLAB);
    expect(model.scenes).toEqual([]);
    expect(t.calls).toEqual([]);
    expect(t.generated()).toBe(0);
  });

  it('creates the row with generated scenes on the creator first read and falls back when the generator fails', async () => {
    const ok = build();
    expect((await ok.service.get(CREATOR, COLLAB)).scenes).toEqual([
      '세안',
      '옷',
      '착용',
    ]);
    expect(ok.calls).toEqual(['create']);

    const failing = build({
      generate: () => Promise.reject(new ContentDraftUnavailableError()),
    });
    expect((await failing.service.get(CREATOR, COLLAB)).scenes).toEqual([
      '도입',
      '제품 사용',
      '마무리',
    ]);
  });

  it('hands the generator only the campaign must-include lines, not the fixed brand lines', async () => {
    const t = build();
    await t.service.get(CREATOR, COLLAB);
    expect(t.generatedInputs).toHaveLength(1);
    expect(t.generatedInputs[0].mustInclude).toEqual(['로고가 보이게']);
  });

  it('lets a programming error through instead of hiding it behind the fallback scenes', async () => {
    const t = build({
      generate: () => Promise.reject(new TypeError('boom')),
    });
    await expect(t.service.get(CREATOR, COLLAB)).rejects.toThrow('boom');
    // 행도 만들어지지 않는다(다음 읽기가 다시 시도한다).
    expect(t.calls).toEqual([]);
  });

  it('keeps a dropped collaboration readable once the contract was concluded and never generates scenes for it', async () => {
    const t = build({ stage: 'DROPPED' });
    const model = await t.service.get(CREATOR, COLLAB);
    expect(model.scenes).toEqual([]);
    expect(model.canEdit).toBe(false);
    expect(t.generated()).toBe(0);
    expect(t.calls).toEqual([]);
  });

  it('refuses a dropped collaboration that never concluded a contract with the contract-first message', async () => {
    const t = build({ stage: 'DROPPED', concluded: false });
    await expect(t.service.get(BRAND, COLLAB)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: '계약이 맺어진 뒤에 기획 방향을 정리할 수 있어요.',
    });
  });

  it('saves a private draft without touching the stage or sending anything', async () => {
    const t = build({ row: { scenes: ['옛'] } });
    const model = await t.service.saveDraft(CREATOR, COLLAB, ['새']);
    expect(model.scenes).toEqual(['새']);
    expect(t.calls).toEqual(['saveDraft:0']);
    expect(t.notified).toEqual([]);
    expect(t.state.stage).toBe('CONTRACTED');
  });

  it('refuses a private save once the review was requested', async () => {
    const t = build({
      stage: 'GUIDED',
      row: { shareCount: 1, sharedAt: NOW, sharedScenes: ['a'] },
    });
    await expect(
      t.service.saveDraft(CREATOR, COLLAB, ['b']),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: '기획 방향을 더 고칠 수 없어요.',
    });
    expect(t.calls).toEqual([]);
  });

  it('advances CONTRACTED to GUIDED and notifies the brand after the commit', async () => {
    const t = build({ row: { scenes: [] } });
    const model = await t.service.requestReview(CREATOR, COLLAB, ['세안']);
    expect(t.calls).toEqual(['share:0', 'advance:CONTRACTED>GUIDED']);
    expect(model).toMatchObject({ scenes: ['세안'], canEdit: false });
    expect(t.notified).toMatchObject([
      {
        userId: BRAND,
        role: 'BRAND',
        kind: 'GUIDE_REVIEW_REQUESTED',
        actor: { name: '하루 한 컵' },
        target: { kind: 'GUIDE', id: COLLAB },
      },
    ]);
  });

  it('keeps the request successful when the notification fails', async () => {
    const t = build({ row: { scenes: [] }, notifyFails: true });
    await expect(
      t.service.requestReview(CREATOR, COLLAB, ['세안']),
    ).resolves.toMatchObject({ scenes: ['세안'] });
  });

  it('throws 409 when the conditional share or the stage move changes no row', async () => {
    const lostShare = build({ row: { scenes: [] }, share: false });
    await expect(
      lostShare.service.requestReview(CREATOR, COLLAB, ['세안']),
    ).rejects.toBeInstanceOf(AppError);
    expect(lostShare.notified).toEqual([]);

    const lostStage = build({ row: { scenes: [] }, advance: false });
    await expect(
      lostStage.service.requestReview(CREATOR, COLLAB, ['세안']),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(lostStage.notified).toEqual([]);
  });

  it('re-requests review in GUIDED without moving the stage and keeps the revision time', async () => {
    const asked = new Date('2026-11-10T00:00:00.000Z');
    const t = build({
      stage: 'GUIDED',
      row: {
        shareCount: 1,
        sharedAt: NOW,
        sharedScenes: ['a'],
        scenes: ['b'],
        revisionRequestedAt: asked,
      },
    });
    const model = await t.service.requestReview(CREATOR, COLLAB, ['b']);
    expect(t.calls).toEqual(['share:1', 'advance:GUIDED>GUIDED']);
    expect(t.state.row?.revisionRequestedAt).toEqual(asked);
    expect(model.canRequestRevision).toBe(false);
  });

  it('lets only the brand request a revision and only under GUIDE_1', async () => {
    const shared = { shareCount: 1, sharedAt: NOW, sharedScenes: ['a'] };
    const ok = build({ stage: 'GUIDED', row: shared });
    const model = await ok.service.requestRevision(BRAND, COLLAB);
    expect(model.revisionRequested).toBe(true);
    expect(ok.notified).toMatchObject([
      {
        userId: CREATOR,
        role: 'CREATOR',
        kind: 'GUIDE_REVISION_REQUESTED',
        actor: { name: '느린결' },
      },
    ]);

    await expect(
      build({ stage: 'GUIDED', row: shared }).service.requestRevision(
        CREATOR,
        COLLAB,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    for (const scope of ['NONE', 'DRAFT_1', 'DRAFT_2'] as const) {
      await expect(
        build({ stage: 'GUIDED', row: shared, scope }).service.requestRevision(
          BRAND,
          COLLAB,
        ),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
    }
    await expect(
      build({
        stage: 'GUIDED',
        row: shared,
        submittedDraft: true,
      }).service.requestRevision(BRAND, COLLAB),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      build({
        stage: 'GUIDED',
        row: { ...shared, revisionRequestedAt: NOW },
      }).service.requestRevision(BRAND, COLLAB),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('reports a pending revision only between the revision request and the second review request', async () => {
    const pending = (row: Partial<ProductionGuide> | null) =>
      build({ stage: 'GUIDED', row }).service.pendingRevision(COLLAB);
    expect(await pending(null)).toBe(false);
    expect(await pending({ shareCount: 1, sharedAt: NOW })).toBe(false);
    expect(
      await pending({ shareCount: 1, sharedAt: NOW, revisionRequestedAt: NOW }),
    ).toBe(true);
    expect(
      await pending({ shareCount: 2, sharedAt: NOW, revisionRequestedAt: NOW }),
    ).toBe(false);
  });

  it('answers 404 for a store collaboration and a stranger', async () => {
    await expect(
      build({ kind: 'STORE_OFFER' }).service.get(CREATOR, COLLAB),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(build().service.get('stranger', COLLAB)).rejects.toMatchObject(
      {
        code: 'NOT_FOUND',
      },
    );
    await expect(
      build().service.get(CREATOR, 'not-a-uuid'),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

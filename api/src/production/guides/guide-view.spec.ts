// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { ProductionGuide } from '@prisma/client';
import { toGuideModel } from './guide-view';

const NOW = new Date('2026-11-11T03:00:00.000Z');

const row = (over: Partial<ProductionGuide> = {}): ProductionGuide => ({
  id: 'g1',
  collaborationId: 'c1',
  termsVersion: 2,
  brandDecides: ['광고 관계 표시'],
  creatorDecides: ['도입부와 이야기 흐름'],
  scenes: ['세안', '옷 고르기'],
  sharedScenes: [],
  draftSavedAt: null,
  sharedAt: null,
  shareCount: 0,
  revisionRequestedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});

const base = {
  collaborationId: 'c1',
  title: '손목 루틴',
  termsVersion: 2,
  revisionScope: 'GUIDE_1' as const,
  fresh: { brandDecides: ['새 줄'], creatorDecides: ['새 줄 2'] },
  hasSubmittedDraft: false,
};

describe('toGuideModel', () => {
  it('gives the creator the working copy and flags changes the brand has not seen', () => {
    const model = toGuideModel({
      ...base,
      role: 'CREATOR',
      stage: 'GUIDED',
      row: row({
        sharedScenes: ['세안'],
        sharedAt: NOW,
        shareCount: 1,
        revisionRequestedAt: NOW,
        draftSavedAt: NOW,
      }),
    });
    expect(model).toMatchObject({
      myRole: 'CREATOR',
      scenes: ['세안', '옷 고르기'],
      draftSavedAt: NOW.toISOString(),
      sharedAt: NOW.toISOString(),
      hasUnsharedChanges: true,
      revisionRequested: true,
      canEdit: true,
      canRequestRevision: false,
    });
  });

  it('never leaks the working copy to the brand', () => {
    const model = toGuideModel({
      ...base,
      role: 'COMMISSIONER',
      stage: 'GUIDED',
      row: row({
        sharedScenes: ['공유한 장면'],
        sharedAt: NOW,
        shareCount: 1,
        draftSavedAt: NOW,
      }),
    });
    expect(model).toMatchObject({
      myRole: 'COMMISSIONER',
      scenes: ['공유한 장면'],
      draftSavedAt: null,
      hasUnsharedChanges: false,
      canEdit: false,
      canRequestRevision: true,
    });
  });

  it('shows the brand no scenes and the fresh columns before any review request', () => {
    const model = toGuideModel({
      ...base,
      role: 'COMMISSIONER',
      stage: 'CONTRACTED',
      row: null,
    });
    expect(model).toMatchObject({
      scenes: [],
      sharedAt: null,
      brandDecides: ['새 줄'],
      creatorDecides: ['새 줄 2'],
      canRequestRevision: false,
    });
    // 행이 있어도 검토 요청 전이면 작업본을 숨긴다.
    expect(
      toGuideModel({
        ...base,
        role: 'COMMISSIONER',
        stage: 'CONTRACTED',
        row: row({ draftSavedAt: NOW }),
      }),
    ).toMatchObject({ scenes: [], draftSavedAt: null });
  });

  it('allows a revision request only for GUIDE_1, in GUIDED, once, before any draft', () => {
    const shared = row({ sharedScenes: ['a'], sharedAt: NOW, shareCount: 1 });
    const can = (over: Record<string, unknown>) =>
      toGuideModel({
        ...base,
        role: 'COMMISSIONER',
        stage: 'GUIDED',
        row: shared,
        ...over,
      }).canRequestRevision;
    expect(can({})).toBe(true);
    expect(can({ revisionScope: 'DRAFT_1' })).toBe(false);
    expect(can({ stage: 'REVIEWING' })).toBe(false);
    expect(can({ hasSubmittedDraft: true })).toBe(false);
    expect(can({ row: row({ ...shared, revisionRequestedAt: NOW }) })).toBe(
      false,
    );
    expect(can({ row: null })).toBe(false);
  });

  it('turns editing off after the review request and back on after a revision request', () => {
    const edit = (
      stage: 'CONTRACTED' | 'GUIDED' | 'REVIEWING',
      r: ProductionGuide | null,
    ) => toGuideModel({ ...base, role: 'CREATOR', stage, row: r }).canEdit;
    expect(edit('CONTRACTED', null)).toBe(true);
    expect(edit('GUIDED', row({ shareCount: 1, sharedAt: NOW }))).toBe(false);
    expect(
      edit(
        'GUIDED',
        row({ shareCount: 1, sharedAt: NOW, revisionRequestedAt: NOW }),
      ),
    ).toBe(true);
    expect(
      edit(
        'GUIDED',
        row({ shareCount: 2, sharedAt: NOW, revisionRequestedAt: NOW }),
      ),
    ).toBe(false);
    expect(edit('REVIEWING', row({ shareCount: 1, sharedAt: NOW }))).toBe(
      false,
    );
  });
});

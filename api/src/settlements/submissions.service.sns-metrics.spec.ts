import { Collaboration } from '@prisma/client';
import { CollaborationPatch } from '../collaborations/collaborations.repository';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import { PostRef } from '../integrations/platform-metrics';
import { OwnershipResult } from '../sns-metrics/sns-metrics.service';
import { SubmissionsService } from './submissions.service';

// 1단계에서는 isAcceptedLink가 틱톡·스레드 주소를 받지 않아(형식 선택지가 없다) 소유 확인 분기에 닿을 수 없다.
// 분기 자체를 시험하려고 링크 형식 검사만 통과시킨다. 형식 검사는 link-rules.spec.ts가 따로 본다.
jest.mock('./link-rules', () => ({ isAcceptedLink: () => true }));

const COLLAB = '44444444-4444-4444-8444-444444444444';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-01T03:00:00.000Z');
const INSTAGRAM_URL = 'https://www.instagram.com/reel/C8abc123/?views=4320';
const TIKTOK_URL = 'https://www.tiktok.com/@haru/video/7123456789';
const THREADS_URL = 'https://www.threads.com/@haru/post/CzAbC123';
const NAVER_URL = 'https://blog.naver.com/haru/223456789012';
const UNPARSEABLE_URL = 'https://example.com/anything';

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

interface Advance {
  id: string;
  from: string;
  to: string;
  patch: CollaborationPatch;
}

function build(kind: 'STORE_OFFER' | 'BRAND_CONTRACT' = 'STORE_OFFER') {
  const advances: Advance[] = [];
  const isOwnedByCalls: Array<{ url: string; handle: string | null }> = [];
  const verifyOwnedCalls: Array<{ creatorId: string; ref: PostRef }> = [];
  const state = {
    owned: true,
    ownership: 'owned' as OwnershipResult,
    connected: true,
    failSchedule: false,
  };
  const target = {
    id: COLLAB,
    kind,
    stage: kind === 'STORE_OFFER' ? 'FUNDED' : 'APPROVED',
    creatorId: CREATOR,
    commissionerId: '55555555-5555-4555-8555-555555555555',
    settlementMethod: 'PER_VIEW',
    submitDueAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
    terms: { format: 'REELS', pieces: 1 },
  } as unknown as Collaboration;

  const collaborations = {
    findById: () => Promise.resolve(target),
    advance: (
      id: string,
      from: string,
      to: string,
      patch: CollaborationPatch = {},
    ) => {
      advances.push({ id, from, to, patch });
      return Promise.resolve(true);
    },
    transaction: <T>(run: (tx: never) => Promise<T>) => run({} as never),
  };
  const repository = {
    findConcludedContractSnapshot: () =>
      Promise.resolve({
        version: 2,
        fee: 350000,
        maxCash: 450000,
        pieces: 1,
        format: 'REELS',
        payoutDays: 7,
        usageRights: 'NONE',
        performance: { ratePer1000: 10000, cap: 100000 },
      }),
  };
  const instagram = {
    getConnection: () =>
      Promise.resolve(state.connected ? { handle: 'moca_daily' } : null),
  };
  const viewCount = {
    isOwnedBy: (url: string, creator: { instagramHandle: string | null }) => {
      isOwnedByCalls.push({ url, handle: creator.instagramHandle });
      return Promise.resolve(state.owned);
    },
  };
  const snsMetrics = {
    verifyOwned: (creatorId: string, ref: PostRef) => {
      verifyOwnedCalls.push({ creatorId, ref });
      return Promise.resolve(state.ownership);
    },
  };
  const service = new SubmissionsService(
    collaborations as never,
    repository as never,
    { getRole: () => Promise.resolve('CREATOR') } as never,
    { getActor: () => Promise.resolve(null) } as never,
    instagram as never,
    viewCount as never,
    snsMetrics as never,
    {
      schedule: () =>
        state.failSchedule
          ? Promise.reject(new Error('queue down'))
          : Promise.resolve(),
      cancel: () => Promise.resolve(),
    },
    { notify: () => Promise.resolve() } as never,
    new FixedClock(),
    { onEnded: () => Promise.resolve() } as never,
    // 브랜드 계약의 제출은 납품 확인을 거치지 않는다.
    {
      requestsOnSubmit: () => false,
      removeOnUndo: () => Promise.resolve(),
    } as never,
  );
  return {
    service,
    advances,
    isOwnedByCalls,
    verifyOwnedCalls,
    state,
  };
}

async function conflictOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('expected the submission to be rejected');
}

describe('SubmissionsService.submit records the post and picks the ownership path', () => {
  it('keeps the legacy ownership check for Instagram and records platform and postKey', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } = build();

    await service.submit(CREATOR, COLLAB, ` ${INSTAGRAM_URL} `);

    expect(verifyOwnedCalls).toEqual([]);
    expect(isOwnedByCalls).toEqual([
      { url: INSTAGRAM_URL, handle: 'moca_daily' },
    ]);
    expect(advances).toHaveLength(1);
    expect(advances[0]).toMatchObject({ from: 'FUNDED', to: 'COUNTING' });
    expect(advances[0].patch).toMatchObject({
      submittedUrl: INSTAGRAM_URL,
      submittedAt: NOW,
      platform: 'INSTAGRAM',
      postKey: 'C8abc123',
    });
  });

  it('verifies ownership through SnsMetricsService for a TikTok link', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } = build();

    await service.submit(CREATOR, COLLAB, TIKTOK_URL);

    expect(isOwnedByCalls).toEqual([]);
    expect(verifyOwnedCalls).toHaveLength(1);
    expect(verifyOwnedCalls[0].creatorId).toBe(CREATOR);
    expect(verifyOwnedCalls[0].ref).toMatchObject({
      platform: 'TIKTOK',
      postKey: '7123456789',
    });
    expect(advances[0].patch).toMatchObject({
      platform: 'TIKTOK',
      postKey: '7123456789',
    });
  });

  it.each<OwnershipResult>(['no-connection', 'not-owned'])(
    'rejects a Threads link with 409 when ownership is %s',
    async (ownership) => {
      const { service, advances, state } = build();
      state.ownership = ownership;

      const error = await conflictOf(
        service.submit(CREATOR, COLLAB, THREADS_URL),
      );

      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe('내 계정의 게시물만 제출할 수 있어요.');
      expect(advances).toEqual([]);
    },
  );

  it('does not ask the SNS service about a Naver blog link and uses the legacy check', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } = build();

    await service.submit(CREATOR, COLLAB, NAVER_URL);

    expect(verifyOwnedCalls).toEqual([]);
    expect(isOwnedByCalls).toHaveLength(1);
    expect(advances[0].patch).toMatchObject({
      platform: 'NAVER_BLOG',
      postKey: expect.any(String) as string,
    });
  });

  it('still submits with null platform and postKey when the link cannot be parsed', async () => {
    const { service, advances, isOwnedByCalls } = build();

    await service.submit(CREATOR, COLLAB, UNPARSEABLE_URL);

    expect(isOwnedByCalls).toHaveLength(1);
    expect(advances).toHaveLength(1);
    expect(advances[0].patch).toMatchObject({
      submittedUrl: UNPARSEABLE_URL,
      platform: null,
      postKey: null,
    });
  });

  it('rejects with the existing message when the legacy ownership check fails', async () => {
    const { service, advances, state } = build();
    state.owned = false;

    const error = await conflictOf(
      service.submit(CREATOR, COLLAB, INSTAGRAM_URL),
    );

    expect(error.message).toBe('내 계정의 게시물만 제출할 수 있어요.');
    expect(advances).toEqual([]);
  });
});

describe('SubmissionsService.submitBrand records the post and picks the ownership path', () => {
  it('records platform and postKey on the move to PUBLISHED and uses the legacy check for Instagram', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } =
      build('BRAND_CONTRACT');

    await service.submit(CREATOR, COLLAB, INSTAGRAM_URL);

    expect(verifyOwnedCalls).toEqual([]);
    expect(isOwnedByCalls).toHaveLength(1);
    expect(advances[0]).toMatchObject({ from: 'APPROVED', to: 'PUBLISHED' });
    expect(advances[0].patch).toMatchObject({
      submittedUrl: INSTAGRAM_URL,
      platform: 'INSTAGRAM',
      postKey: 'C8abc123',
    });
  });

  it('verifies ownership through SnsMetricsService for a TikTok link', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } =
      build('BRAND_CONTRACT');

    await service.submit(CREATOR, COLLAB, TIKTOK_URL);

    expect(isOwnedByCalls).toEqual([]);
    expect(verifyOwnedCalls).toHaveLength(1);
    expect(advances[0].patch).toMatchObject({
      platform: 'TIKTOK',
      postKey: '7123456789',
    });
  });

  it('rejects a link that is not in my account with 409', async () => {
    const { service, advances, state } = build('BRAND_CONTRACT');
    state.ownership = 'not-owned';

    const error = await conflictOf(service.submit(CREATOR, COLLAB, TIKTOK_URL));

    expect(error.message).toBe('내 계정의 게시물만 제출할 수 있어요.');
    expect(advances).toEqual([]);
  });

  it('submits with null platform and postKey when the link cannot be parsed', async () => {
    const { service, advances } = build('BRAND_CONTRACT');

    await service.submit(CREATOR, COLLAB, UNPARSEABLE_URL);

    expect(advances[0].patch).toMatchObject({ platform: null, postKey: null });
  });
});

describe('SubmissionsService.submit undo', () => {
  it('clears platform and postKey together with the link when scheduling fails after the post was recorded', async () => {
    const { service, advances, state } = build();
    state.failSchedule = true;

    await expect(service.submit(CREATOR, COLLAB, TIKTOK_URL)).rejects.toThrow(
      'queue down',
    );

    expect(advances).toHaveLength(2);
    expect(advances[0].patch).toMatchObject({
      platform: 'TIKTOK',
      postKey: '7123456789',
    });
    expect(advances[1]).toMatchObject({ from: 'COUNTING', to: 'FUNDED' });
    expect(advances[1].patch).toEqual({
      submittedUrl: null,
      submittedAt: null,
      platform: null,
      postKey: null,
      countingEndsAt: null,
    });
  });
});

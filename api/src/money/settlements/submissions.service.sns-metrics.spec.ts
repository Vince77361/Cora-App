import { Collaboration, ContentFormat, Prisma } from '@prisma/client';
import { CollaborationPatch } from '../../collab/collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { PostRef } from '../../core/integrations/platform-metrics';
import {
  OwnershipResult,
  SnsReadFailedError,
} from '../../matching/sns-metrics';
import {
  YoutubeQuotaError,
  YoutubeVideoNotFoundError,
  type YoutubeVideoStats,
} from '../../core/integrations/youtube';
import { ExternalServiceError } from '../../core/integrations/http/external-service-error';
import {
  BlogFeedError,
  BlogPostCheck,
  BlogRef,
} from '../../core/integrations/blog-feed/blog-feed.port';
import { SubmissionsService } from './submissions.service';

// 링크 형식 검사(isAcceptedLink)는 모의하지 않는다: 새 형식(틱톡·스레드)의 판정도 실제 규칙으로 지나가야
// 형식과 주소가 어긋난 시험이 여기서 걸린다. 그래서 시험마다 주소에 맞는 형식을 협업의 조건에 넣는다.

const COLLAB = '44444444-4444-4444-8444-444444444444';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-01T03:00:00.000Z');
const FUNDED_AT = new Date('2026-11-30T00:00:00.000Z');
const INSTAGRAM_URL = 'https://www.instagram.com/reel/C8abc123/';
const TIKTOK_URL = 'https://www.tiktok.com/@haru/video/7123456789';
const THREADS_URL = 'https://www.threads.com/@haru/post/CzAbC123';
const NAVER_URL = 'https://blog.naver.com/haru/223456789012';
// 쇼츠 형식 검사는 통과하지만 parseSnsPostUrl이 해석하지 못하는 주소(id가 11자가 아니다).
const SHORTS_URL = 'https://www.youtube.com/shorts/aB3_-xY9zQw';
const TISTORY_URL = 'https://myblog.tistory.com/123';
const UNPARSEABLE_URL = 'https://www.youtube.com/shorts/abc123';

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

function build(
  kind: 'STORE_OFFER' | 'BRAND_CONTRACT' = 'STORE_OFFER',
  format: ContentFormat = 'REELS',
  open: string[] = ['INSTAGRAM', 'TIKTOK', 'THREADS'],
  settlementMethod: 'FIXED' | 'PER_VIEW' | 'FIXED_AND_PER_VIEW' = 'PER_VIEW',
) {
  const advances: Advance[] = [];
  const isOwnedByCalls: Array<{ url: string; handle: string | null }> = [];
  const verifyOwnedCalls: Array<{ creatorId: string; ref: PostRef }> = [];
  const scheduled: string[] = [];
  const state = {
    owned: true,
    ownership: 'owned' as OwnershipResult,
    verifyError: null as Error | null,
    connected: true,
    failSchedule: false,
    // 같은 게시물을 이미 쓴 다른 협업(없으면 null).
    otherUse: null as { id: string } | null,
    // advance가 던질 오류(동시 제출이 부분 유일 인덱스에 진 경우).
    advanceError: null as Error | null,
    // 쇼츠: 영상 읽기 결과(오류면 던진다)와 채널 묶기 결과.
    video: {
      channelId: 'UC_mine',
      views: 10,
      likes: null,
      comments: null,
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
    } as YoutubeVideoStats | Error,
    binding: 'BOUND' as 'BOUND' | 'MATCHED' | 'MISMATCH' | 'TAKEN',
    // 블로그: 프로필에서 본인 확인한 네이버 블로그 아이디(없으면 null)와 RSS에서 글을 찾은 결과(오류면 던진다).
    verifiedBlogId: null as string | null,
    // 이 협업의 추적 링크 code(링크가 없는 협업은 null).
    trackingCode: null as string | null,
    blogPost: {
      found: true,
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
      containsNeedle: false,
    } as BlogPostCheck | Error,
  };
  const findPostCalls: Array<{
    blog: BlogRef;
    postKey: string;
    needle: string | null;
  }> = [];
  const readVideoCalls: string[] = [];
  const bindCalls: Array<{ creatorId: string; platform: string; id: string }> =
    [];
  const reuseLookups: Array<{
    platform: string;
    postKey: string;
    exceptId: string;
  }> = [];
  const target = {
    id: COLLAB,
    kind,
    stage: kind === 'STORE_OFFER' ? 'FUNDED' : 'APPROVED',
    creatorId: CREATOR,
    commissionerId: '55555555-5555-4555-8555-555555555555',
    settlementMethod,
    submitDueAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
    terms: { format, pieces: 1 },
    fundedAt: FUNDED_AT,
  } as unknown as Collaboration;

  const collaborations = {
    findById: () => Promise.resolve(target),
    advance: (
      id: string,
      from: string,
      to: string,
      patch: CollaborationPatch = {},
    ) => {
      if (state.advanceError) return Promise.reject(state.advanceError);
      advances.push({ id, from, to, patch });
      return Promise.resolve(true);
    },
    findOtherByPostKey: (
      platform: string,
      postKey: string,
      exceptId: string,
    ) => {
      reuseLookups.push({ platform, postKey, exceptId });
      return Promise.resolve(state.otherUse);
    },
    transaction: <T>(run: (tx: never) => Promise<T>) => run({} as never),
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
      if (state.verifyError) return Promise.reject(state.verifyError);
      return Promise.resolve(state.ownership);
    },
  };
  const service = new SubmissionsService(
    collaborations as never,
    { getRole: () => Promise.resolve('CREATOR') } as never,
    {
      getActor: () => Promise.resolve(null),
      verifiedNaverBlogId: () => Promise.resolve(state.verifiedBlogId),
      bindOrMatchChannel: (creatorId: string, platform: string, id: string) => {
        bindCalls.push({ creatorId, platform, id });
        return Promise.resolve(state.binding);
      },
    } as never,
    instagram as never,
    viewCount as never,
    snsMetrics as never,
    {
      schedule: (name: string) => {
        scheduled.push(name);
        return state.failSchedule
          ? Promise.reject(new Error('queue down'))
          : Promise.resolve();
      },
      repeatDaily: () => Promise.resolve(),
      cancel: () => Promise.resolve(),
    },
    { notify: () => Promise.resolve() } as never,
    new FixedClock(),
    { onEnded: () => Promise.resolve() } as never,
    // 이 시험은 게시물 기록과 소유 확인만 본다: 납품 확인 요청은 deliveries 시험이 따로 본다.
    {
      requestsOnSubmit: () => false,
      removeOnUndo: () => Promise.resolve(),
    } as never,
    SnsPlatformGate.of(open),
    {
      readVideo: (videoId: string) => {
        readVideoCalls.push(videoId);
        return state.video instanceof Error
          ? Promise.reject(state.video)
          : Promise.resolve(state.video);
      },
    },
    {
      findPost: (blog: BlogRef, postKey: string, needle: string | null) => {
        findPostCalls.push({ blog, postKey, needle });
        return state.blogPost instanceof Error
          ? Promise.reject(state.blogPost)
          : Promise.resolve(state.blogPost);
      },
    } as never,
    { trackingCodeFor: () => Promise.resolve(state.trackingCode) } as never,
  );
  return {
    service,
    reuseLookups,
    advances,
    isOwnedByCalls,
    verifyOwnedCalls,
    scheduled,
    readVideoCalls,
    bindCalls,
    findPostCalls,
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
  it('verifies an Instagram link through SnsMetricsService and records platform and postKey', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } = build();

    await service.submit(CREATOR, COLLAB, ` ${INSTAGRAM_URL} `);

    expect(isOwnedByCalls).toEqual([]);
    expect(verifyOwnedCalls).toHaveLength(1);
    expect(verifyOwnedCalls[0].ref).toMatchObject({
      platform: 'INSTAGRAM',
      postKey: 'C8abc123',
    });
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
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } = build(
      'STORE_OFFER',
      'TIKTOK_VIDEO',
    );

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

  it('rejects a Threads link with the existing conflict when the account is not the owner', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'THREADS_POST');
    state.ownership = 'not-owned';

    const error = await conflictOf(
      service.submit(CREATOR, COLLAB, THREADS_URL),
    );

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe('내 계정의 게시물만 제출할 수 있어요.');
    expect(advances).toEqual([]);
  });

  it.each<[ContentFormat, string, string]>([
    ['REELS', INSTAGRAM_URL, '인스타그램 계정을 먼저 연결해 주세요.'],
    ['TIKTOK_VIDEO', TIKTOK_URL, '틱톡 계정을 먼저 연결해 주세요.'],
    ['THREADS_POST', THREADS_URL, '스레드 계정을 먼저 연결해 주세요.'],
  ])(
    'maps no-connection to a connect-first conflict for %s',
    async (format, url, message) => {
      const { service, advances, state, reuseLookups } = build(
        'STORE_OFFER',
        format,
      );
      state.ownership = 'no-connection';

      const error = await conflictOf(service.submit(CREATOR, COLLAB, url));

      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe(message);
      expect(advances).toEqual([]);
      expect(reuseLookups).toEqual([]);
    },
  );

  it.each<[ContentFormat, string, string]>([
    ['REELS', INSTAGRAM_URL, '인스타그램 계정을 다시 연결해 주세요.'],
    ['TIKTOK_VIDEO', TIKTOK_URL, '틱톡 계정을 다시 연결해 주세요.'],
    ['THREADS_POST', THREADS_URL, '스레드 계정을 다시 연결해 주세요.'],
  ])(
    'maps needs-reconnect to a reconnect conflict for %s',
    async (format, url, message) => {
      const { service, advances, state } = build('STORE_OFFER', format);
      state.ownership = 'needs-reconnect';

      const error = await conflictOf(service.submit(CREATOR, COLLAB, url));

      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe(message);
      expect(advances).toEqual([]);
    },
  );

  it('maps SnsReadFailedError to 503 UNAVAILABLE', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'TIKTOK_VIDEO');
    state.verifyError = new SnsReadFailedError('RATE_LIMITED');

    const error = await conflictOf(service.submit(CREATOR, COLLAB, TIKTOK_URL));

    expect(error.code).toBe('UNAVAILABLE');
    expect(error.message).toBe(
      '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    );
    expect(advances).toEqual([]);
  });

  it('lets an unexpected error from the ownership check through untouched', async () => {
    const { service, state } = build('STORE_OFFER', 'TIKTOK_VIDEO');
    state.verifyError = new Error('db down');

    await expect(service.submit(CREATOR, COLLAB, TIKTOK_URL)).rejects.toThrow(
      'db down',
    );
  });

  it('skips the ownership check while the platform is closed', async () => {
    const { service, advances, isOwnedByCalls, verifyOwnedCalls } = build(
      'STORE_OFFER',
      'TIKTOK_VIDEO',
      ['THREADS'],
    );

    await service.submit(CREATOR, COLLAB, TIKTOK_URL);

    // 닫힌 플랫폼은 쇼츠처럼 소유 확인 없이 받는다(설계 Ruling 3).
    expect(verifyOwnedCalls).toEqual([]);
    expect(isOwnedByCalls).toEqual([]);
    expect(advances[0].patch).toMatchObject({
      platform: 'TIKTOK',
      postKey: '7123456789',
    });
  });

  it('rejects a TikTok post already used by another collaboration', async () => {
    const { service, advances, state, reuseLookups } = build(
      'STORE_OFFER',
      'TIKTOK_VIDEO',
    );
    state.otherUse = { id: '99999999-9999-4999-8999-999999999999' };

    const error = await conflictOf(service.submit(CREATOR, COLLAB, TIKTOK_URL));

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
    expect(reuseLookups).toEqual([
      { platform: 'TIKTOK', postKey: '7123456789', exceptId: COLLAB },
    ]);
    expect(advances).toEqual([]);
  });

  it('checks reuse for Threads and Instagram', async () => {
    const threads = build('STORE_OFFER', 'THREADS_POST');
    await threads.service.submit(CREATOR, COLLAB, THREADS_URL);
    expect(threads.reuseLookups).toHaveLength(1);
    expect(threads.reuseLookups[0].platform).toBe('THREADS');

    const instagram = build();
    await instagram.service.submit(CREATOR, COLLAB, INSTAGRAM_URL);
    expect(instagram.reuseLookups).toEqual([
      { platform: 'INSTAGRAM', postKey: 'C8abc123', exceptId: COLLAB },
    ]);
  });

  it('instagram post without connection and without per-view pay is accepted without ownership check', async () => {
    const { service, advances, state, isOwnedByCalls } = build(
      'STORE_OFFER',
      'REELS',
      undefined,
      'FIXED',
    );
    state.ownership = 'no-connection';

    await service.submit(CREATOR, COLLAB, INSTAGRAM_URL);

    // 고정 현금·혜택만 있는 릴스는 연결이 없어도 받는다(3단계 설계 5.2). 납품 확인이 방어선이다.
    expect(isOwnedByCalls).toEqual([]);
    expect(advances).toHaveLength(1);
    expect(advances[0].patch).toMatchObject({
      platform: 'INSTAGRAM',
      postKey: 'C8abc123',
    });
  });

  it("instagram post with per-view pay and no connection is 409 '인스타그램 계정을 먼저 연결해 주세요.'", async () => {
    for (const method of ['PER_VIEW', 'FIXED_AND_PER_VIEW'] as const) {
      const { service, advances, state } = build(
        'STORE_OFFER',
        'CARD_NEWS',
        undefined,
        method,
      );
      state.ownership = 'no-connection';

      const error = await conflictOf(
        service.submit(
          CREATOR,
          COLLAB,
          'https://www.instagram.com/p/C8abc123/',
        ),
      );

      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe('인스타그램 계정을 먼저 연결해 주세요.');
      expect(advances).toEqual([]);
    }
  });

  it('treats an instagram connection that needs reconnecting as no connection when there is no per-view pay', async () => {
    const { service, advances, state } = build(
      'STORE_OFFER',
      'REELS',
      undefined,
      'FIXED',
    );
    state.ownership = 'needs-reconnect';

    await service.submit(CREATOR, COLLAB, INSTAGRAM_URL);

    expect(advances).toHaveLength(1);
  });

  it('still checks ownership of an instagram post without per-view pay when a connection exists', async () => {
    const { service, advances, state } = build(
      'STORE_OFFER',
      'REELS',
      undefined,
      'FIXED',
    );
    state.ownership = 'not-owned';

    const error = await conflictOf(
      service.submit(CREATOR, COLLAB, INSTAGRAM_URL),
    );

    expect(error.message).toBe('내 계정의 게시물만 제출할 수 있어요.');
    expect(advances).toEqual([]);
  });

  it('keeps the no-connection rule of TikTok even without per-view pay', async () => {
    const { service, advances, state } = build(
      'STORE_OFFER',
      'TIKTOK_VIDEO',
      undefined,
      'FIXED',
    );
    state.ownership = 'no-connection';

    const error = await conflictOf(service.submit(CREATOR, COLLAB, TIKTOK_URL));

    expect(error.message).toBe('틱톡 계정을 먼저 연결해 주세요.');
    expect(advances).toEqual([]);
  });

  it('maps a unique violation on the post key to the same conflict', async () => {
    const { service, state } = build('STORE_OFFER', 'TIKTOK_VIDEO');
    // 부분 유일 인덱스의 위반은 열 이름 배열(1단계 db-spec이 고정한 모양)로 온다.
    state.advanceError = new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['platform', 'post_key'] },
    });

    const error = await conflictOf(service.submit(CREATOR, COLLAB, TIKTOK_URL));

    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
  });

  it('also recognises the unique violation by the index name', async () => {
    const { service, state } = build('STORE_OFFER', 'THREADS_POST');
    state.advanceError = new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: 'collaborations_sns_post_key' },
    });

    const error = await conflictOf(
      service.submit(CREATOR, COLLAB, THREADS_URL),
    );

    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
  });

  it('does not read a unique violation on some other post_key constraint as the reuse conflict', async () => {
    const { service, state } = build('STORE_OFFER', 'TIKTOK_VIDEO');
    state.advanceError = new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['creator_id', 'post_key'] },
    });

    await expect(service.submit(CREATOR, COLLAB, TIKTOK_URL)).rejects.toBe(
      state.advanceError,
    );
  });

  it('does not turn an unrelated unique violation into the reuse conflict', async () => {
    const { service, state } = build('STORE_OFFER', 'TIKTOK_VIDEO');
    state.advanceError = new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['offer_id'] },
    });

    await expect(service.submit(CREATOR, COLLAB, TIKTOK_URL)).rejects.toBe(
      state.advanceError,
    );
  });

  it.each([
    ['a non-11-char id', UNPARSEABLE_URL],
    [
      'a youtu.be address with an extra segment',
      'https://youtu.be/aB3_-xY9zQw/extra',
    ],
  ])(
    'rejects a shorts link with %s before any read, binding or legacy check',
    async (_name, url) => {
      const {
        service,
        advances,
        readVideoCalls,
        bindCalls,
        isOwnedByCalls,
        verifyOwnedCalls,
        reuseLookups,
      } = build('STORE_OFFER', 'SHORTS');

      const error = await conflictOf(service.submit(CREATOR, COLLAB, url));

      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toBe('링크 형식을 확인해 주세요.');
      expect(advances).toEqual([]);
      expect(readVideoCalls).toEqual([]);
      expect(bindCalls).toEqual([]);
      expect(isOwnedByCalls).toEqual([]);
      expect(verifyOwnedCalls).toEqual([]);
      expect(reuseLookups).toEqual([]);
    },
  );
});

describe('SubmissionsService.submit on a brand contract', () => {
  // 브랜드 계약의 링크 제출 길을 지웠다: 소프트 삭제되지 않은 브랜드 협업이 남아 있어도 단계를 옮기거나 작업을 올리지 않는다.
  it('rejects a link submission on a brand contract', async () => {
    const { service, advances, scheduled, verifyOwnedCalls, isOwnedByCalls } =
      build('BRAND_CONTRACT');

    const error = await conflictOf(
      service.submit(CREATOR, COLLAB, INSTAGRAM_URL),
    );

    expect(error.code).toBe('CONFLICT');
    expect(advances).toEqual([]);
    expect(scheduled).toEqual([]);
    expect(verifyOwnedCalls).toEqual([]);
    expect(isOwnedByCalls).toEqual([]);
  });
});

describe('SubmissionsService.submit undo', () => {
  it('clears platform and postKey together with the link when scheduling fails after the post was recorded', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'TIKTOK_VIDEO');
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
      trackingLinkFound: null,
      countingEndsAt: null,
    });
  });
});

describe('SubmissionsService.submit with a YouTube Shorts link', () => {
  const settle = (p: Promise<unknown>) => conflictOf(p);

  it('binds the channel on the first submission and records platform and postKey', async () => {
    const { service, advances, bindCalls, isOwnedByCalls, verifyOwnedCalls } =
      build('STORE_OFFER', 'SHORTS');

    await service.submit(CREATOR, COLLAB, SHORTS_URL);

    expect(bindCalls).toEqual([
      { creatorId: CREATOR, platform: 'YOUTUBE', id: 'UC_mine' },
    ]);
    expect(isOwnedByCalls).toEqual([]);
    expect(verifyOwnedCalls).toEqual([]);
    expect(advances[0].patch).toMatchObject({
      submittedUrl: SHORTS_URL,
      platform: 'YOUTUBE',
      postKey: 'aB3_-xY9zQw',
    });
  });

  it('accepts the same channel on a later collaboration', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'SHORTS');
    state.binding = 'MATCHED';

    await service.submit(CREATOR, COLLAB, SHORTS_URL);

    expect(advances).toHaveLength(1);
  });

  it('rejects another channel than the first one', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'SHORTS');
    state.binding = 'MISMATCH';

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe(
      '처음 제출한 유튜브 채널의 영상만 낼 수 있어요.',
    );
    expect(advances).toEqual([]);
  });

  it('rejects a channel another creator already uses', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'SHORTS');
    state.binding = 'TAKEN';

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe('다른 크리에이터가 이미 쓰는 채널이에요.');
    expect(advances).toEqual([]);
  });

  it('rejects a video published before the collaboration started', async () => {
    const { service, advances, bindCalls, state } = build(
      'STORE_OFFER',
      'SHORTS',
    );
    state.video = {
      channelId: 'UC_mine',
      views: 1,
      likes: null,
      comments: null,
      publishedAt: new Date(FUNDED_AT.getTime() - 1),
    };

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.message).toBe(
      '협업이 시작된 뒤에 올린 영상만 제출할 수 있어요.',
    );
    expect(bindCalls).toEqual([]);
    expect(advances).toEqual([]);
  });

  it('accepts a video published exactly when the collaboration started', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'SHORTS');
    state.video = {
      channelId: 'UC_mine',
      views: 1,
      likes: null,
      comments: null,
      publishedAt: FUNDED_AT,
    };

    await service.submit(CREATOR, COLLAB, SHORTS_URL);

    expect(advances).toHaveLength(1);
  });

  it('rejects a video another collaboration already used, before binding the channel', async () => {
    const { service, advances, bindCalls, reuseLookups, state } = build(
      'STORE_OFFER',
      'SHORTS',
    );
    state.otherUse = { id: 'other' };

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
    expect(reuseLookups).toEqual([
      { platform: 'YOUTUBE', postKey: 'aB3_-xY9zQw', exceptId: COLLAB },
    ]);
    expect(bindCalls).toEqual([]);
    expect(advances).toEqual([]);
  });

  it('rejects a video that cannot be found', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'SHORTS');
    state.video = new YoutubeVideoNotFoundError();

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe(
      '영상을 찾지 못했어요. 전체 공개로 올렸는지 확인해 주세요.',
    );
    expect(advances).toEqual([]);
  });

  it.each([
    ['a quota error', () => new YoutubeQuotaError()],
    ['a network error', () => new ExternalServiceError('youtube', 'TIMEOUT')],
  ])('answers 503 on %s', async (_name, make) => {
    const { service, advances, state } = build('STORE_OFFER', 'SHORTS');
    state.video = make();

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.code).toBe('UNAVAILABLE');
    expect(error.message).toBe(
      '영상을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    );
    expect(advances).toEqual([]);
  });

  it('does not hide an unexpected error as a missing video', async () => {
    const { service, state } = build('STORE_OFFER', 'SHORTS');
    state.video = new TypeError('boom');

    await expect(service.submit(CREATOR, COLLAB, SHORTS_URL)).rejects.toThrow(
      TypeError,
    );
  });

  it('turns a lost race on the post key index into the duplicate message', async () => {
    const { service, state } = build('STORE_OFFER', 'SHORTS');
    state.advanceError = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
      meta: { target: ['platform', 'post_key'] },
    });

    const error = await settle(service.submit(CREATOR, COLLAB, SHORTS_URL));

    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
  });

  it('checks duplicates for Naver blog links too', async () => {
    const { service, reuseLookups, state } = build('STORE_OFFER', 'BLOG');
    state.otherUse = { id: 'other' };

    const error = await settle(service.submit(CREATOR, COLLAB, NAVER_URL));

    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
    expect(reuseLookups[0].platform).toBe('NAVER_BLOG');
  });

  it('labels the platforms in the connection messages', () => {
    const { service } = build();
    const label = (p: string) =>
      (service as unknown as Record<string, (p: string) => string>)[
        'platformLabel'
      ](p);
    expect(label('YOUTUBE')).toBe('유튜브');
    expect(label('NAVER_BLOG')).toBe('블로그');
    expect(label('TISTORY')).toBe('블로그');
    expect(label('INSTAGRAM')).toBe('인스타그램');
    expect(label('TIKTOK')).toBe('틱톡');
    expect(label('THREADS')).toBe('스레드');
  });
});

describe('SubmissionsService.submit with a blog link', () => {
  const settle = (p: Promise<unknown>) => conflictOf(p);

  it('checks a Naver post in the rss and records platform, postKey and an unknown tracking link result', async () => {
    const {
      service,
      advances,
      findPostCalls,
      isOwnedByCalls,
      verifyOwnedCalls,
      readVideoCalls,
    } = build('STORE_OFFER', 'BLOG');

    await service.submit(CREATOR, COLLAB, NAVER_URL);

    expect(findPostCalls).toEqual([
      {
        blog: { platform: 'NAVER_BLOG', blogId: 'haru' },
        postKey: 'haru/223456789012',
        // 이 협업에는 추적 링크가 없다(클릭 수당이 없다): 찾을 code가 없다.
        needle: null,
      },
    ]);
    // 블로그는 옛 조회수 길도 SNS 연결 길도 쓰지 않는다. 주인은 확인한 블로그 아이디로만 가른다.
    expect(isOwnedByCalls).toEqual([]);
    expect(verifyOwnedCalls).toEqual([]);
    expect(readVideoCalls).toEqual([]);
    expect(advances).toHaveLength(1);
    expect(advances[0].patch).toMatchObject({
      submittedUrl: NAVER_URL,
      platform: 'NAVER_BLOG',
      postKey: 'haru/223456789012',
      trackingLinkFound: null,
    });
  });

  it('looks for the tracking link code in the post and records whether it was found', async () => {
    const found = build('STORE_OFFER', 'BLOG');
    found.state.trackingCode = 'AbCdEfGh12';
    found.state.blogPost = {
      found: true,
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
      containsNeedle: true,
    };
    await found.service.submit(CREATOR, COLLAB, NAVER_URL);
    expect(found.findPostCalls[0].needle).toBe('AbCdEfGh12');
    expect(found.advances[0].patch).toMatchObject({ trackingLinkFound: true });

    const missing = build('STORE_OFFER', 'BLOG');
    missing.state.trackingCode = 'AbCdEfGh12';
    missing.state.blogPost = {
      found: true,
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
      containsNeedle: false,
    };
    await missing.service.submit(CREATOR, COLLAB, NAVER_URL);
    expect(missing.findPostCalls[0].needle).toBe('AbCdEfGh12');
    // 못 찾아도 제출은 막지 않는다. 값만 false로 남는다.
    expect(missing.advances).toHaveLength(1);
    expect(missing.advances[0].patch).toMatchObject({
      trackingLinkFound: false,
    });
  });

  it('keeps the unknown tracking link result when the feed cannot see the body (Naver)', async () => {
    const naver = build('STORE_OFFER', 'BLOG');
    naver.state.trackingCode = 'AbCdEfGh12';
    naver.state.blogPost = {
      found: true,
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
      containsNeedle: null,
    };
    await naver.service.submit(CREATOR, COLLAB, NAVER_URL);
    // 못 찾았다(false)가 아니라 확인 불가(null)로 남아야 사장님 화면에 경고가 뜨지 않는다.
    expect(naver.advances[0].patch).toMatchObject({ trackingLinkFound: null });
  });

  it('leaves the tracking link result unknown when the collaboration has no link', async () => {
    const none = build('STORE_OFFER', 'BLOG');
    none.state.blogPost = {
      found: true,
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
      containsNeedle: true,
    };
    await none.service.submit(CREATOR, COLLAB, NAVER_URL);
    expect(none.findPostCalls[0].needle).toBeNull();
    expect(none.advances[0].patch).toMatchObject({ trackingLinkFound: null });
  });

  it('checks a Tistory post the same way and does not ask who owns the blog', async () => {
    const { service, advances, findPostCalls, state } = build(
      'STORE_OFFER',
      'BLOG',
    );
    // 네이버 블로그를 확인한 크리에이터도 티스토리 글은 아이디 비교 없이 받는다.
    state.verifiedBlogId = 'someone_else';

    await service.submit(CREATOR, COLLAB, TISTORY_URL);

    expect(findPostCalls).toEqual([
      {
        blog: { platform: 'TISTORY', blogId: 'myblog' },
        postKey: 'myblog/123',
        needle: null,
      },
    ]);
    expect(advances[0].patch).toMatchObject({
      submittedUrl: TISTORY_URL,
      platform: 'TISTORY',
      postKey: 'myblog/123',
    });
  });

  it('accepts a post published exactly when the collaboration started and rejects one a moment before', async () => {
    const ok = build('STORE_OFFER', 'BLOG');
    ok.state.blogPost = {
      found: true,
      publishedAt: FUNDED_AT,
      containsNeedle: false,
    };
    await ok.service.submit(CREATOR, COLLAB, NAVER_URL);
    expect(ok.advances).toHaveLength(1);

    const early = build('STORE_OFFER', 'BLOG');
    early.state.blogPost = {
      found: true,
      publishedAt: new Date(FUNDED_AT.getTime() - 1),
      containsNeedle: false,
    };
    const error = await settle(
      early.service.submit(CREATOR, COLLAB, NAVER_URL),
    );
    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe(
      '협업이 시작된 뒤에 올린 글만 제출할 수 있어요.',
    );
    expect(early.advances).toEqual([]);
  });

  it('cannot prove the period without a publish date, so it rejects with the period message', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'BLOG');
    state.blogPost = { found: true, publishedAt: null, containsNeedle: false };

    const error = await settle(service.submit(CREATOR, COLLAB, NAVER_URL));

    expect(error.message).toBe(
      '협업이 시작된 뒤에 올린 글만 제출할 수 있어요.',
    );
    expect(advances).toEqual([]);
  });

  it('answers 409 when the post is not in the rss', async () => {
    const { service, advances, reuseLookups, state } = build(
      'STORE_OFFER',
      'BLOG',
    );
    state.blogPost = { found: false, publishedAt: null, containsNeedle: false };

    const error = await settle(service.submit(CREATOR, COLLAB, NAVER_URL));

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe(
      '블로그 글을 찾지 못했어요. 전체 공개로 올렸는지 확인하고, 방금 올렸다면 몇 분 뒤 다시 제출해 주세요.',
    );
    expect(advances).toEqual([]);
    expect(reuseLookups).toEqual([]);
  });

  it.each(['not_found', 'invalid', 'too_large'] as const)(
    'answers 409 asking to turn rss on when the feed is %s',
    async (kind) => {
      const { service, advances, state } = build('STORE_OFFER', 'BLOG');
      state.blogPost = new BlogFeedError(kind);

      const error = await settle(service.submit(CREATOR, COLLAB, NAVER_URL));

      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe(
        '블로그 RSS를 받을 수 없어요. 블로그 설정에서 RSS 공개를 켜 주세요.',
      );
      expect(advances).toEqual([]);
    },
  );

  it('answers 503 when the blog cannot be reached right now', async () => {
    const { service, advances, state } = build('STORE_OFFER', 'BLOG');
    state.blogPost = new BlogFeedError('unavailable');

    const error = await settle(service.submit(CREATOR, COLLAB, NAVER_URL));

    expect(error.code).toBe('UNAVAILABLE');
    expect(error.message).toBe(
      '블로그를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    );
    expect(advances).toEqual([]);
  });

  it('does not hide an unexpected error as a missing post', async () => {
    const { service, state } = build('STORE_OFFER', 'BLOG');
    state.blogPost = new TypeError('boom');

    await expect(service.submit(CREATOR, COLLAB, NAVER_URL)).rejects.toThrow(
      TypeError,
    );
  });

  it('only takes posts of the blog the creator verified in the profile, before reading the rss', async () => {
    const { service, advances, findPostCalls, state } = build(
      'STORE_OFFER',
      'BLOG',
    );
    state.verifiedBlogId = 'mine_blog';

    const error = await settle(service.submit(CREATOR, COLLAB, NAVER_URL));

    expect(error.code).toBe('CONFLICT');
    expect(error.message).toBe('프로필에서 확인한 블로그의 글만 낼 수 있어요.');
    expect(findPostCalls).toEqual([]);
    expect(advances).toEqual([]);
  });

  it('accepts the verified blog regardless of letter case and any blog when none is verified', async () => {
    const same = build('STORE_OFFER', 'BLOG');
    same.state.verifiedBlogId = 'HARU';
    await same.service.submit(CREATOR, COLLAB, NAVER_URL);
    expect(same.advances).toHaveLength(1);

    const none = build('STORE_OFFER', 'BLOG');
    none.state.verifiedBlogId = null;
    await none.service.submit(CREATOR, COLLAB, NAVER_URL);
    expect(none.advances).toHaveLength(1);
  });

  it.each([
    ['a naver blog home', 'https://blog.naver.com/haru'],
    ['a naver post list', 'https://blog.naver.com/PostList.naver?blogId=haru'],
    ['a naver path with letters', 'https://blog.naver.com/haru/abc'],
    ['a tistory category', 'https://myblog.tistory.com/category/food'],
    ['a tistory home', 'https://myblog.tistory.com/'],
    ['a nested tistory host', 'https://a.b.tistory.com/123'],
  ])('rejects %s because it is not a post address', async (_name, url) => {
    const { service, advances, findPostCalls, reuseLookups } = build(
      'STORE_OFFER',
      'BLOG',
    );

    const error = await settle(service.submit(CREATOR, COLLAB, url));

    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.message).toBe('링크 형식을 확인해 주세요.');
    expect(advances).toEqual([]);
    expect(findPostCalls).toEqual([]);
    expect(reuseLookups).toEqual([]);
  });

  it('blocks reuse of a Tistory post too, and turns a lost race into the duplicate message', async () => {
    const dup = build('STORE_OFFER', 'BLOG');
    dup.state.otherUse = { id: 'other' };
    const error = await settle(
      dup.service.submit(CREATOR, COLLAB, TISTORY_URL),
    );
    expect(error.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
    expect(dup.reuseLookups[0]).toMatchObject({
      platform: 'TISTORY',
      postKey: 'myblog/123',
    });

    const race = build('STORE_OFFER', 'BLOG');
    race.state.advanceError = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
      meta: { target: ['platform', 'post_key'] },
    });
    const lost = await settle(race.service.submit(CREATOR, COLLAB, NAVER_URL));
    expect(lost.message).toBe('이미 다른 협업에 쓰인 게시물이에요.');
  });

  it('uses the same post key for different spellings of one post', async () => {
    const a = build('STORE_OFFER', 'BLOG');
    await a.service.submit(
      CREATOR,
      COLLAB,
      'https://MyBlog.tistory.com/0123?fromRss=true',
    );
    const b = build('STORE_OFFER', 'BLOG');
    await b.service.submit(CREATOR, COLLAB, 'https://myblog.tistory.com/123');
    expect(a.advances[0].patch.postKey).toBe('myblog/123');
    expect(a.advances[0].patch.postKey).toBe(b.advances[0].patch.postKey);
  });
});

import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  CollaborationStage,
  ContentFormat,
  PrismaClient,
  SettlementMethod,
} from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { SecretBox } from '../src/core/common/crypto/secret-box';
import { FakeInstagramAdapter } from '../src/core/integrations/instagram/fake-instagram.adapter';
import { InstagramPort } from '../src/core/integrations/instagram/instagram.port';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { SNS_SECRET_BOX } from '../src/matching/sns-metrics/sns-secret-box';
import { connectInstagram } from './helpers/connect-instagram';
import { createOffer } from './helpers/create-offer';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakeStoragePort } from './support/fake-storage.port';
import { OTHER, USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
// 한국 시간 낮 12시(화): 방해 금지 시간이 아니다.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const PERSONAL =
  '개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요.';
const TAKEN = '이미 다른 크리에이터가 연결한 계정이에요.';
const RESTART = '연결을 다시 시작해 주세요.';
const REUSED = '이미 다른 협업에 쓰인 게시물이에요.';
const NOT_OWN = '내 계정의 게시물만 제출할 수 있어요.';
const DISCONNECT_BLOCKED =
  '진행 중인 협업이 있어 지금은 연동을 해제할 수 없어요.';
const SWITCH_BLOCKED =
  '진행 중인 협업이 있어 지금은 다른 계정으로 바꿀 수 없어요.';
const SIGNED = { 'x-fake-sns-signature': 'fake-signed' };

jest.setTimeout(60000);

interface ConnectionBody {
  handle: string;
  followers: number | null;
}
interface ProfileBody {
  instagramHandle: string | null;
  instagramConnected: boolean;
  followers: number | null;
}

interface PostBody {
  id: string;
  kind: string;
  caption: string | null;
  thumbnailUrl: string;
  durationSec: number | null;
  sizeBytes: number | null;
}
interface DraftBody {
  source: string;
  kind: string;
  mediaPath: string;
  thumbnailPath: string | null;
  caption: string | null;
  instagramMediaId: string;
  photoUrl: string;
  videoPath: string | null;
  durationSec: number | null;
}
interface FeaturedBody {
  position: number;
  videoUrl: string | null;
  durationSec: number | null;
  kind: string;
  instagramMediaId: string | null;
  caption: string | null;
}

// 초안에서 저장 요청에 담는 필드만 고른다(photoUrl은 미리보기용).
function toPutItem(draft: DraftBody) {
  return {
    source: draft.source,
    kind: draft.kind,
    mediaPath: draft.mediaPath,
    thumbnailPath: draft.thumbnailPath,
    caption: draft.caption,
    instagramMediaId: draft.instagramMediaId,
    videoPath: draft.videoPath,
    durationSec: draft.durationSec,
  };
}

describe('instagram', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;

  const setRole = (role: 'STORE' | 'CREATOR') =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const begin = (who: Record<string, string> = auth) =>
    request(server).post('/sns/connections/instagram/connect').set(who);
  const stateOf = (res: request.Response): string => {
    const url = (res.body as { connectUrl: string }).connectUrl;
    const state = new URL(url).searchParams.get('state');
    if (state === null) throw new Error('no state in connectUrl');
    return state;
  };
  // begin → complete를 실제 흐름대로 지나되 응답을 돌려준다(실패를 보는 시험용). 성공만 보면 connectInstagram을 쓴다.
  const complete = async (
    code: unknown,
    who: Record<string, string> = auth,
  ) => {
    const begun = await begin(who).expect(200);
    return request(server)
      .post('/sns/connections/instagram/connect/complete')
      .set(who)
      .send({ code, state: stateOf(begun) });
  };
  const connect = (handle: string) => connectInstagram(server, auth, handle);
  const getConnection = () =>
    request(server).get('/instagram/connection').set(auth);
  const disconnect = () =>
    request(server).delete('/sns/connections/instagram').set(auth);
  const listPosts = () => request(server).get('/instagram/posts').set(auth);
  const importPosts = (postIds: unknown) =>
    request(server).post('/instagram/posts/import').set(auth).send({ postIds });
  const putFeatured = (items: unknown[]) =>
    request(server)
      .put('/creators/me/featured-posts')
      .set(auth)
      .send({ items });
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const instagramRow = () =>
    prisma.snsConnection.findFirst({
      where: { creatorId: USER_A, platform: 'INSTAGRAM' },
    });

  async function seedUser(role: 'STORE' | 'CREATOR'): Promise<string> {
    const id = randomUUID();
    await prisma.user.create({ data: { id, role } });
    return id;
  }

  // USER_A(크리에이터)가 맡은 협업을 DB에 바로 만든다.
  async function seedCollaboration(
    stage: CollaborationStage,
    settlementMethod: SettlementMethod = 'PER_VIEW',
    format: ContentFormat = 'REELS',
  ) {
    const commissionerId = await seedUser('STORE');
    return prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage,
        commissionerId,
        creatorId: USER_A,
        terms: {
          format,
          viewRatePerThousand: 2000,
          perViewCap: 60000,
        },
        settlementMethod,
      },
    });
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    // 견본 사진 주소(picsum)로 네트워크를 타지 않게 손으로 쓴 대체로 바꾼다.
    // 영상 본체(MEDIA)는 네트워크를 쓰지 않으므로 가짜 어댑터의 견본 mp4를 그대로 쓴다(짝수 번호가 영상 게시물).
    const sampleVideos = new FakeInstagramAdapter();
    jest
      .spyOn(app.get(InstagramPort), 'fetchMedia')
      .mockImplementation((token, postId, part = 'MEDIA') =>
        part === 'MEDIA' && Number(postId.slice('fake-post-'.length)) % 2 === 0
          ? sampleVideos.fetchMedia(token, postId, part)
          : Promise.resolve({
              bytes: Buffer.from(`bytes-of-${postId}`),
              contentType: 'image/jpeg',
            }),
      );
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    scheduler.jobs.length = 0;
    clock.set(T0);
    await setRole('CREATOR');
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server)
      .post('/sns/connections/instagram/connect')
      .expect(401);
    await request(server)
      .post('/sns/connections/instagram/connect/complete')
      .send({ code: 'x', state: 'y' })
      .expect(401);
    await request(server).get('/instagram/connection').expect(401);
    await request(server).delete('/sns/connections/instagram').expect(401);
  });

  it('old instagram connect endpoints are gone (404)', async () => {
    for (const res of [
      await request(server).post('/instagram/connect').set(auth),
      await request(server)
        .post('/instagram/connect/complete')
        .set(auth)
        .send({ code: 'haru_cafe' }),
      await request(server).delete('/instagram/connection').set(auth),
    ]) {
      expect(res.status).toBe(404);
    }
    expect(await prisma.instagramConnection.count()).toBe(0);
    expect(await prisma.snsConnection.count()).toBe(0);
  });

  it('is for creators only', async () => {
    await setRole('STORE');
    for (const res of [
      await begin(),
      await getConnection(),
      await disconnect(),
    ]) {
      expect(res.status).toBe(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
    }
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it('returns 404 before connecting', async () => {
    const res = await getConnection().expect(404);
    expect(codeOf(res)).toBe('NOT_FOUND');
  });

  it('connects instagram through the sns connections api and shows it in GET /instagram/connection', async () => {
    const res = (await complete('haru_cafe')).body as Record<string, unknown>;
    expect(res).toMatchObject({
      platform: 'INSTAGRAM',
      handle: 'haru_cafe',
      status: 'ACTIVE',
    });
    // 가짜 연결의 팔로워 수는 0이다(실제는 /me의 followers_count).
    const read = await getConnection().expect(200);
    expect(read.body as ConnectionBody).toEqual({
      handle: 'haru_cafe',
      followers: 0,
    });
    const list = await request(server)
      .get('/sns/connections')
      .set(auth)
      .expect(200);
    expect(
      (list.body as Array<{ platform: string; handle: string }>).map((c) => [
        c.platform,
        c.handle,
      ]),
    ).toEqual([['INSTAGRAM', 'haru_cafe']]);
  });

  it('stores the token sealed in sns_connections only, never in the mirror', async () => {
    await connect('haru_cafe');
    const row = await instagramRow();
    expect(row?.accessTokenEnc).not.toBeNull();
    expect(row?.accessTokenEnc).not.toContain('fake:haru_cafe');
    const box = app.get<SecretBox>(SNS_SECRET_BOX);
    expect(box.open(row!.accessTokenEnc!)).toBe('fake:haru_cafe');
    const mirror = await prisma.instagramConnection.findUniqueOrThrow({
      where: { creatorId: USER_A },
    });
    expect(mirror.tokenEnc).toBeNull();
  });

  it("rejects complete with another user's state (400)", async () => {
    await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
    // B가 시작해 받은 state를 A가 쓴다(링크를 공유받은 경우).
    const begunByB = await begin(authB).expect(200);
    const res = await request(server)
      .post('/sns/connections/instagram/connect/complete')
      .set(auth)
      .send({ code: 'haru_cafe', state: stateOf(begunByB) })
      .expect(400);
    expect(messageOf(res)).toBe(RESTART);
    expect(await prisma.snsConnection.count()).toBe(0);
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it('rejects a tampered state (400) and gives no state for a closed platform', async () => {
    const begun = await request(server)
      .post('/sns/connections/tiktok/connect')
      .set(auth);
    // 이 앱은 인스타그램만 켰다. 틱톡 시작은 닫혀 있어 state를 받을 수 없다.
    expect(begun.status).toBe(409);
    const instagramState = stateOf(await begin().expect(200));
    const res = await request(server)
      .post('/sns/connections/instagram/connect/complete')
      .set(auth)
      .send({ code: 'haru_cafe', state: `${instagramState}x` })
      .expect(400);
    expect(messageOf(res)).toBe(RESTART);
  });

  it('rejects a personal account (409 with the personal account message)', async () => {
    const res = await complete('personal_minji');
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe('CONFLICT');
    expect(messageOf(res)).toBe(PERSONAL);
    expect(await prisma.snsConnection.count()).toBe(0);
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it('overwrites the profile handle and shows the connection on the profile', async () => {
    await request(server)
      .put('/creators/me')
      .set(auth)
      .send({
        displayName: '민지',
        instagramHandle: 'typed_by_hand',
        ...REGION,
      })
      .expect(200);
    await connect('haru_cafe');
    const res = await request(server).get('/creators/me').set(auth).expect(200);
    expect(res.body as ProfileBody).toMatchObject({
      instagramHandle: 'haru_cafe',
      instagramConnected: true,
      followers: 0,
    });
    // 연결한 뒤 프로필을 고쳐도(아이디를 빼도) 연결 표시와 연결된 아이디는 그대로다.
    const saved = await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', ...REGION })
      .expect(200);
    expect(saved.body as ProfileBody).toMatchObject({
      instagramHandle: 'haru_cafe',
      instagramConnected: true,
      followers: 0,
    });
  });

  it('keeps the connected handle when the profile is saved with another handle', async () => {
    await connect('haru_cafe');
    await request(server)
      .put('/creators/me')
      .set(auth)
      .send({
        displayName: '민지',
        instagramHandle: 'someone_else',
        ...REGION,
      })
      .expect(200);
    const res = await request(server).get('/creators/me').set(auth).expect(200);
    expect(res.body as ProfileBody).toMatchObject({
      instagramHandle: 'haru_cafe',
      instagramConnected: true,
    });
  });

  it('gives a profile created after connecting the connected handle', async () => {
    await connect('haru_cafe');
    const created = await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', ...REGION })
      .expect(200);
    expect(created.body as ProfileBody).toMatchObject({
      instagramHandle: 'haru_cafe',
      instagramConnected: true,
      followers: 0,
    });
  });

  it('reports a creator without a connection as not connected', async () => {
    await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', ...REGION })
      .expect(200);
    const res = await request(server).get('/creators/me').set(auth).expect(200);
    expect(res.body as ProfileBody).toMatchObject({
      instagramConnected: false,
      followers: null,
    });
  });

  it('rejects a handle whose mirror another creator still holds, rolling back both tables', async () => {
    const other = await seedUser('CREATOR');
    await prisma.instagramConnection.create({
      data: { creatorId: other, handle: 'haru_cafe', refreshedAt: T0 },
    });
    const res = await complete('haru_cafe');
    expect(res.status).toBe(409);
    expect(messageOf(res)).toBe(TAKEN);
    expect(await prisma.instagramConnection.count()).toBe(1);
    expect(await prisma.snsConnection.count()).toBe(0);
  });

  it('rejects an account another creator is connected to', async () => {
    await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
    await connectInstagram(server, authB, 'haru_cafe');
    const res = await complete('haru_cafe');
    expect(res.status).toBe(409);
    expect(messageOf(res)).toBe(TAKEN);
  });

  it('lets the same creator connect again with another handle', async () => {
    await connect('haru_cafe');
    await connect('haru_two');
    const rows = await prisma.instagramConnection.findMany();
    expect(rows.map((r) => r.handle)).toEqual(['haru_two']);
    expect(await prisma.snsConnection.count()).toBe(1);
  });

  it('rejects a missing or empty code', async () => {
    expect((await complete(undefined)).status).toBe(400);
    expect((await complete('   ')).status).toBe(400);
    expect((await complete(123)).status).toBe(400);
  });

  it('disconnects through the sns connections api and deletes the mirror', async () => {
    await connect('haru_cafe');
    await disconnect().expect(204);
    await getConnection().expect(404);
    expect(await prisma.instagramConnection.count()).toBe(0);
    expect(await instagramRow()).toMatchObject({
      status: 'REVOKED',
      accessTokenEnc: null,
    });
    // 풀린 계정은 다른 크리에이터가 연결할 수 있다.
    await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
    await connectInstagram(server, authB, 'haru_cafe');
    // 이미 풀렸으면 연결이 없어 404다.
    await disconnect().expect(404);
  });

  it('lowercases the handle and treats another letter case as the same account', async () => {
    const res = await complete('@Haru_Cafe');
    expect((res.body as ConnectionBody).handle).toBe('haru_cafe');
    expect((await getConnection().expect(200)).body).toMatchObject({
      handle: 'haru_cafe',
    });
  });

  it('rejects a handle in a bad format with 400', async () => {
    const res = await complete('haru cafe!');
    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it.each(['AWAITING_PAYMENT', 'FUNDED', 'COUNTING', 'HALTED'] as const)(
    'refuses to disconnect while a reels collaboration is %s',
    async (stage) => {
      await connect('haru_cafe');
      await seedCollaboration(stage);
      const res = await disconnect().expect(409);
      expect(messageOf(res)).toBe(DISCONNECT_BLOCKED);
      await getConnection().expect(200);
    },
  );

  it('also refuses to disconnect while a fixed-cash reels collaboration holds money (format rule)', async () => {
    await connect('haru_cafe');
    await seedCollaboration('FUNDED', 'FIXED');
    const res = await disconnect().expect(409);
    expect(messageOf(res)).toBe(DISCONNECT_BLOCKED);
  });

  it('lets the creator disconnect when no reels collaboration is in progress', async () => {
    await connect('haru_cafe');
    await seedCollaboration('SETTLED');
    await seedCollaboration('CANCELLED');
    // 다른 플랫폼 형식의 협업은 인스타그램 해제를 막지 않는다.
    await seedCollaboration('FUNDED', 'PER_VIEW', 'SHORTS');
    await disconnect().expect(204);
  });

  it.each(['AWAITING_PAYMENT', 'COUNTING'] as const)(
    'refuses to switch to another handle while a reels collaboration is %s',
    async (stage) => {
      await connect('haru_cafe');
      await seedCollaboration(stage);
      const res = await complete('haru_two');
      expect(res.status).toBe(409);
      expect(messageOf(res)).toBe(SWITCH_BLOCKED);
      expect((await getConnection().expect(200)).body).toMatchObject({
        handle: 'haru_cafe',
      });
    },
  );

  it('lets the creator reconnect the same handle while a reels collaboration is in progress', async () => {
    await connect('haru_cafe');
    await seedCollaboration('COUNTING');
    clock.set(new Date(T0.getTime() + DAY));
    const before = await instagramRow();
    await connect('haru_cafe');
    const after = await instagramRow();
    // 다시 연결하면 같은 행을 새 만료로 덮어쓴다.
    expect(after?.id).toBe(before?.id);
    expect(after?.accessExpiresAt?.getTime()).toBeGreaterThan(
      before!.accessExpiresAt!.getTime(),
    );
  });

  it('lets a creator whose legacy row was migrated reconnect the same handle while a reels collaboration is in progress', async () => {
    await prisma.user.upsert({
      where: { id: USER_A },
      update: {},
      create: { id: USER_A, role: 'CREATOR' },
    });
    // 마이그레이션이 옮긴 모양: 재연결 필요, 계정 id 자리에 legacy:{handle}, 거울은 토큰 없이 남는다.
    await prisma.snsConnection.create({
      data: {
        creatorId: USER_A,
        platform: 'INSTAGRAM',
        externalAccountId: 'legacy:haru_cafe',
        handle: 'haru_cafe',
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'LEGACY_MIGRATED',
        consentedAt: T0,
      },
    });
    await prisma.instagramConnection.create({
      data: { creatorId: USER_A, handle: 'haru_cafe', refreshedAt: T0 },
    });
    await seedCollaboration('COUNTING');
    // 거울이 남아 있어도 쓸 수 있는 연결이 아니라 404다. 그래야 연결 화면이 "연동하기"를 보여 다시 연결할 수 있다.
    await getConnection().expect(404);
    await connect('haru_cafe');
    expect(await instagramRow()).toMatchObject({
      status: 'ACTIVE',
      externalAccountId: 'fake-instagram-haru_cafe',
    });
    expect(await prisma.instagramConnection.count()).toBe(1);
    expect((await getConnection().expect(200)).body).toMatchObject({
      handle: 'haru_cafe',
    });
  });

  it('instagram deauthorize callback revokes and deletes the mirror', async () => {
    await connect('haru_cafe');
    await request(server)
      .post('/sns/callbacks/instagram/deauthorize')
      .set('content-type', 'application/json')
      .set(SIGNED)
      .send(JSON.stringify({ externalAccountId: 'fake-instagram-haru_cafe' }))
      .expect(200);
    expect(await instagramRow()).toMatchObject({
      status: 'REVOKED',
      lastErrorCode: 'PLATFORM_DEAUTHORIZED',
      accessTokenEnc: null,
    });
    expect(await prisma.instagramConnection.count()).toBe(0);
    await getConnection().expect(404);
  });

  it('instagram data deletion callback soft-deletes the connection and deletes the mirror', async () => {
    await connect('haru_cafe');
    const res = await request(server)
      .post('/sns/callbacks/instagram/data-deletion')
      .set('content-type', 'application/json')
      .set(SIGNED)
      .send(JSON.stringify({ externalAccountId: 'fake-instagram-haru_cafe' }))
      .expect(200);
    expect(res.body).toHaveProperty('confirmation_code');
    expect((await instagramRow())?.deletedAt).not.toBeNull();
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it('oauth return route redirects without login', async () => {
    const res = await request(server)
      .get('/sns/oauth/instagram/callback?error=access_denied')
      .expect(302);
    expect(res.headers.location).toBe(
      'cora://sns-callback?platform=instagram&error=denied',
    );
  });

  describe('per-view reels', () => {
    const PER_VIEW = { perView: { ratePerThousand: 2000, cap: 60000 } };
    const reel = (code: string) => `https://www.instagram.com/reel/${code}/`;

    async function publishStoreOfB(): Promise<void> {
      await prisma.user.create({ data: { id: OTHER, role: 'STORE' } });
      await prisma.store.create({
        data: {
          ownerId: OTHER,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '남의 가게',
          neighborhood: '성수동',
          intro: '성수동의 작은 카페예요.',
          ...REGION,
          defaultFormat: 'REELS',
          publishedAt: T0,
        },
      });
      await prisma.creatorProfile.create({
        data: { userId: USER_A, displayName: '모카', ...REGION },
      });
    }

    // 사장님(user-b)이 조회수 수당 릴스 오퍼를 보내고, 크리에이터가 수락하고, 사장님이 결제해 돈을 보관한다.
    async function acceptAndFund(): Promise<string> {
      const sent = await request(server)
        .post('/offers')
        .set(authB)
        .send({ creatorId: USER_A, format: 'REELS', reward: PER_VIEW })
        .expect(201);
      const accepted = await request(server)
        .post(`/offers/${(sent.body as { id: string }).id}/accept`)
        .set(auth)
        .send({ version: 1 })
        .expect(200);
      const collaborationId = (accepted.body as { collaborationId: string })
        .collaborationId;
      const paid = await request(server)
        .post(`/collaborations/${collaborationId}/payments`)
        .set(authB)
        .send({ method: 'CARD' })
        .expect(201);
      await request(server)
        .post(
          `/dev/fake-payments/${(paid.body as { paymentId: string }).paymentId}/approve`,
        )
        .set(authB)
        .send()
        .expect(200);
      return collaborationId;
    }
    const submit = (collaborationId: string, url: string) =>
      request(server)
        .post(`/collaborations/${collaborationId}/submission`)
        .set(auth)
        .send({ url });

    // 같은 크리에이터에게 열린 오퍼는 가게마다 하나라, 두 번째 조회수 수당 협업은 다른 가게로 DB에 바로 FUNDED로 만든다.
    async function seedFundedPerView(): Promise<string> {
      const ownerId = await seedUser('STORE');
      const store = await prisma.store.create({
        data: {
          ownerId,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '하루 한 컵',
          neighborhood: '성수동',
          ...REGION,
          defaultFormat: 'REELS',
          publishedAt: T0,
        },
      });
      const columns = {
        format: 'REELS' as const,
        voucherName: null,
        voucherValue: null,
        voucherPeople: null,
        fixedCash: 0,
        viewRatePerThousand: 2000,
        perViewCap: 60000,
        usageRights: 'STORE_REPOST_3M' as const,
      };
      const offer = await createOffer(prisma, {
        storeId: store.id,
        creatorId: USER_A,
        ...columns,
        status: 'ACCEPTED',
        expiresAt: new Date(T0.getTime() + 7 * DAY),
        createdAt: T0,
        acceptedAt: T0,
      });
      const collaboration = await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'FUNDED',
          commissionerId: ownerId,
          creatorId: USER_A,
          offerId: offer.id,
          storeId: store.id,
          terms: { ...columns, pieces: 1 },
          settlementMethod: 'PER_VIEW',
          fundedAt: T0,
          submitDueAt: new Date(T0.getTime() + 14 * DAY),
        },
      });
      return collaboration.id;
    }

    it("per-view reels end to end: connect → accept → pay → submit (someone else's post 409, same post twice 409) → snapshot stores views and metrics → disconnect blocked while in progress", async () => {
      await publishStoreOfB();
      await connect('moca_daily');
      const first = await acceptAndFund();
      const second = await seedFundedPerView();

      // 해석되지 않는 인스타그램 주소는 소유 확인·재사용 검사를 건너뛰지 못하게 형식 오류로 막는다.
      for (const url of [
        'https://www.instagram.com/reel/views-1/x',
        'https://www.instagram.com/p/AB.C/',
      ]) {
        const bad = await submit(first, url).expect(400);
        expect(messageOf(bad)).toBe('링크 형식을 확인해 주세요.');
      }

      // 가짜 지표는 게시물 키에 notmine이 있으면 내 게시물이 아니라고 답한다.
      const notMine = await submit(first, reel('notmine-1')).expect(409);
      expect(messageOf(notMine)).toBe(NOT_OWN);

      await submit(first, reel('views-4321')).expect(200);
      expect(
        await prisma.collaboration.findUniqueOrThrow({ where: { id: first } }),
      ).toMatchObject({
        stage: 'COUNTING',
        platform: 'INSTAGRAM',
        postKey: 'views-4321',
      });
      // 같은 게시물은 다른 협업에 다시 쓸 수 없다(주소 모양이 달라도 같은 shortcode).
      const reused = await submit(
        second,
        'https://instagram.com/p/views-4321/?igsh=abc',
      ).expect(409);
      expect(messageOf(reused)).toBe(REUSED);

      // 제출 직후의 스냅샷 작업(0일째)이 연결 계정으로 지표를 읽어 남긴다.
      await scheduler.runDue(clock.now());
      const [snapshot] = await prisma.viewSnapshot.findMany({
        where: { collaborationId: first },
        orderBy: { dayIndex: 'asc' },
      });
      expect(snapshot).toMatchObject({ dayIndex: 0, views: 4321 });
      expect(snapshot.metrics).toMatchObject({
        v: 1,
        platform: 'INSTAGRAM',
      });

      const blocked = await disconnect().expect(409);
      expect(messageOf(blocked)).toBe(DISCONNECT_BLOCKED);
    });

    it('accepts a fixed-cash reels submission without a connection', async () => {
      await publishStoreOfB();
      const sent = await request(server)
        .post('/offers')
        .set(authB)
        .send({
          creatorId: USER_A,
          format: 'REELS',
          reward: { fixedCash: 50000 },
        })
        .expect(201);
      const accepted = await request(server)
        .post(`/offers/${(sent.body as { id: string }).id}/accept`)
        .set(auth)
        .send({ version: 1 })
        .expect(200);
      const collaborationId = (accepted.body as { collaborationId: string })
        .collaborationId;
      const paid = await request(server)
        .post(`/collaborations/${collaborationId}/payments`)
        .set(authB)
        .send({ method: 'CARD' })
        .expect(201);
      await request(server)
        .post(
          `/dev/fake-payments/${(paid.body as { paymentId: string }).paymentId}/approve`,
        )
        .set(authB)
        .send()
        .expect(200);

      // 조회수 수당이 없으면 연결이 없어도 소유 확인 없이 받는다(3단계 설계 5.2).
      await submit(collaborationId, reel('fixed-1')).expect(200);
      expect(await prisma.snsConnection.count()).toBe(0);
    });

    it('asks a creator without a connection to connect first for a per-view reels submission', async () => {
      await publishStoreOfB();
      await connect('moca_daily');
      const collaborationId = await acceptAndFund();
      await disconnect().expect(409);
      // 연결을 DB에서 해제된 것으로 만든다(진행 중이라 API로는 풀 수 없다).
      await prisma.snsConnection.updateMany({
        where: { creatorId: USER_A, platform: 'INSTAGRAM' },
        data: { status: 'REVOKED', accessTokenEnc: null },
      });
      const res = await submit(collaborationId, reel('views-10')).expect(409);
      expect(messageOf(res)).toBe('인스타그램 계정을 먼저 연결해 주세요.');
    });
  });

  describe('posts', () => {
    it('rejects requests with no token', async () => {
      await request(server).get('/instagram/posts').expect(401);
      await request(server)
        .post('/instagram/posts/import')
        .send({ postIds: ['fake-post-1'] })
        .expect(401);
    });

    it('is for creators only', async () => {
      await connect('haru_cafe');
      await setRole('STORE');
      for (const res of [
        await listPosts(),
        await importPosts(['fake-post-1']),
      ]) {
        expect(res.status).toBe(403);
        expect(codeOf(res)).toBe('FORBIDDEN');
      }
      await prisma.user.update({ where: { id: USER_A }, data: { role: null } });
      expect((await listPosts()).status).toBe(403);
    });

    it('returns 404 for the list and the import before connecting', async () => {
      expect((await listPosts().expect(404)).status).toBe(404);
      await importPosts(['fake-post-1']).expect(404);
    });

    it('lists the twelve sample posts after connecting', async () => {
      await connect('haru_cafe');
      const res = await listPosts().expect(200);
      const posts = res.body as PostBody[];
      expect(posts).toHaveLength(12);
      expect(posts[0]).toEqual({
        id: 'fake-post-1',
        kind: 'PHOTO',
        caption: '견본 게시물 1',
        thumbnailUrl: 'https://picsum.photos/seed/cora-ig-1/600/600',
        durationSec: null,
        sizeBytes: null,
      });
      expect(posts[1]).toMatchObject({
        id: 'fake-post-2',
        kind: 'VIDEO',
        durationSec: 30,
        sizeBytes: 8 * 1024 * 1024,
      });
    });

    it('rejects an empty, too long or repeated post id list with 400', async () => {
      await connect('haru_cafe');
      await importPosts([]).expect(400);
      await importPosts([
        'fake-post-1',
        'fake-post-3',
        'fake-post-5',
        'fake-post-7',
      ]).expect(400);
      await importPosts(['fake-post-1', 'fake-post-1']).expect(400);
      await importPosts('fake-post-1').expect(400);
    });

    it('returns 404 for a post id that is not in the connected account', async () => {
      await connect('haru_cafe');
      const res = await importPosts(['fake-post-1', 'fake-post-99']).expect(
        404,
      );
      expect(codeOf(res)).toBe('NOT_FOUND');
    });

    it('imports posts and the drafts save as they are through PUT /creators/me/featured-posts', async () => {
      await connect('haru_cafe');
      const res = await importPosts(['fake-post-3', 'fake-post-2']).expect(200);
      const drafts = res.body as DraftBody[];
      expect(drafts).toHaveLength(2);
      expect(drafts[0]).toMatchObject({
        source: 'INSTAGRAM',
        kind: 'PHOTO',
        thumbnailPath: null,
        caption: '견본 게시물 3',
        instagramMediaId: 'fake-post-3',
      });
      expect(drafts[0].mediaPath).toMatch(
        new RegExp(`^featured-posts/${USER_A}/[0-9a-f-]{36}\\.jpg$`),
      );
      // 영상 게시물은 첫 화면 그림(photos)과 영상 파일(portfolio)을 함께 복사한다.
      expect(drafts[1]).toMatchObject({
        kind: 'VIDEO',
        instagramMediaId: 'fake-post-2',
        durationSec: 30,
      });
      expect(drafts[1].thumbnailPath).toBe(drafts[1].mediaPath);
      expect(drafts[1].videoPath).toMatch(
        new RegExp(`^featured-videos/${USER_A}/[0-9a-f-]{36}\\.mp4$`),
      );
      expect(drafts[0].videoPath).toBeNull();
      const storage = app.get<FakeStoragePort>(StoragePort);
      expect(storage.uploaded.map((u) => [u.bucket, u.path])).toEqual([
        ['photos', drafts[0].mediaPath],
        ['photos', drafts[1].mediaPath],
        ['portfolio', drafts[1].videoPath],
      ]);
      const copied = storage.uploaded[2];
      expect(copied.contentType).toBe('video/mp4');
      expect(copied.bytes.subarray(4, 8).toString()).toBe('ftyp');
      expect(drafts[0].photoUrl).toBe(storage.publicUrl(drafts[0].mediaPath));

      // 앱은 받은 초안의 저장 필드를 그대로 저장 요청에 넣는다(photoUrl은 미리보기용이라 요청에 없다. 서버는 모르는 필드를 400으로 막는다).
      const items = drafts.map(toPutItem);
      const saved = await putFeatured(items).expect(200);
      expect(
        (saved.body as FeaturedBody[]).map((p) => [
          p.position,
          p.kind,
          p.instagramMediaId,
          p.caption,
        ]),
      ).toEqual([
        [1, 'PHOTO', 'fake-post-3', '견본 게시물 3'],
        [2, 'VIDEO', 'fake-post-2', '견본 게시물 2'],
      ]);
      const video = (saved.body as FeaturedBody[])[1];
      expect(video.durationSec).toBe(30);
      expect(video.videoUrl).toBe(
        storage.publicUrl(drafts[1].videoPath ?? '', 'portfolio'),
      );
      expect((saved.body as FeaturedBody[])[0].videoUrl).toBeNull();

      // 목록에서 빠지면 복사해 둔 영상 파일도 지운다.
      await putFeatured([]).expect(200);
      expect(storage.removed).toEqual([
        { bucket: 'portfolio', paths: [drafts[1].videoPath] },
      ]);
    });

    it('returns 409 for a post that is already a featured post', async () => {
      await connect('haru_cafe');
      const first = await importPosts(['fake-post-1']).expect(200);
      await putFeatured((first.body as DraftBody[]).map(toPutItem)).expect(200);
      const res = await importPosts(['fake-post-5', 'fake-post-1']).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      // 지운 대표 게시물은 다시 가져올 수 있다.
      await putFeatured([]).expect(200);
      await importPosts(['fake-post-1']).expect(200);
    });
  });
});

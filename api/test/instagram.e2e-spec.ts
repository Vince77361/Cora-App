import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { CollaborationStage, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { SecretBox } from '../src/core/common/crypto/secret-box';
import { FakeInstagramAdapter } from '../src/core/integrations/instagram/fake-instagram.adapter';
import { InstagramPort } from '../src/core/integrations/instagram/instagram.port';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { InstagramService } from '../src/matching/instagram/instagram.service';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeStoragePort } from './support/fake-storage.port';
import { USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };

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

  const setRole = (role: 'STORE' | 'CREATOR') =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const begin = () => request(server).post('/instagram/connect').set(auth);
  const complete = (code: unknown) =>
    request(server)
      .post('/instagram/connect/complete')
      .set(auth)
      .send({ code });
  const getConnection = () =>
    request(server).get('/instagram/connection').set(auth);
  const disconnect = () =>
    request(server).delete('/instagram/connection').set(auth);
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

  async function seedUser(role: 'STORE' | 'CREATOR'): Promise<string> {
    const id = randomUUID();
    await prisma.user.create({ data: { id, role } });
    return id;
  }

  // USER_A(크리에이터)가 맡은 협업을 DB에 바로 만든다.
  async function seedCollaboration(
    stage: CollaborationStage,
    settlementMethod: 'PER_VIEW' | 'NONE' = 'PER_VIEW',
  ) {
    const commissionerId = await seedUser('STORE');
    return prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage,
        commissionerId,
        creatorId: USER_A,
        terms: {
          format: 'REELS',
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
    await setRole('CREATOR');
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).post('/instagram/connect').expect(401);
    await request(server)
      .post('/instagram/connect/complete')
      .send({ code: 'x' })
      .expect(401);
    await request(server).get('/instagram/connection').expect(401);
    await request(server).delete('/instagram/connection').expect(401);
  });

  it('is for creators only', async () => {
    await setRole('STORE');
    for (const res of [
      await begin(),
      await complete('haru_cafe'),
      await getConnection(),
      await disconnect(),
    ]) {
      expect(res.status).toBe(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
    }
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it('begins a connect with the fake deep link', async () => {
    const res = await begin().expect(200);
    expect(res.body).toEqual({ connectUrl: 'cora-dev://fake-instagram' });
  });

  it('returns 404 before connecting', async () => {
    const res = await getConnection().expect(404);
    expect(codeOf(res)).toBe('NOT_FOUND');
  });

  it('connects the typed handle and stores followers', async () => {
    const res = await complete('haru_cafe').expect(200);
    expect(res.body).toEqual({ handle: 'haru_cafe', followers: 2100 });
    const read = await getConnection().expect(200);
    expect(read.body as ConnectionBody).toEqual({
      handle: 'haru_cafe',
      followers: 2100,
    });
  });

  it('stores the token sealed, never in plain text', async () => {
    await complete('haru_cafe').expect(200);
    const row = await prisma.instagramConnection.findUniqueOrThrow({
      where: { creatorId: USER_A },
    });
    expect(row.tokenEnc).not.toBeNull();
    expect(row.tokenEnc).not.toContain('fake-instagram-token');
    const box = app.get(SecretBox);
    expect(box.open(row.tokenEnc!)).toBe('fake-instagram-token-haru_cafe');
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
    await complete('haru_cafe').expect(200);
    const res = await request(server).get('/creators/me').set(auth).expect(200);
    expect(res.body as ProfileBody).toMatchObject({
      instagramHandle: 'haru_cafe',
      instagramConnected: true,
      followers: 2100,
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
      followers: 2100,
    });
  });

  it('keeps the connected handle when the profile is saved with another handle', async () => {
    await complete('haru_cafe').expect(200);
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
    await complete('haru_cafe').expect(200);
    const created = await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', ...REGION })
      .expect(200);
    expect(created.body as ProfileBody).toMatchObject({
      instagramHandle: 'haru_cafe',
      instagramConnected: true,
      followers: 2100,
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

  it('rejects a handle already connected by another creator', async () => {
    const other = await seedUser('CREATOR');
    await prisma.instagramConnection.create({
      data: { creatorId: other, handle: 'haru_cafe', refreshedAt: new Date() },
    });
    const res = await complete('haru_cafe').expect(409);
    expect(codeOf(res)).toBe('CONFLICT');
    expect(await prisma.instagramConnection.count()).toBe(1);
  });

  it('lets the same creator connect again with another handle', async () => {
    await complete('haru_cafe').expect(200);
    await complete('haru_two').expect(200);
    const rows = await prisma.instagramConnection.findMany();
    expect(rows.map((r) => r.handle)).toEqual(['haru_two']);
  });

  it('rejects a missing or empty code', async () => {
    await complete(undefined).expect(400);
    await complete('   ').expect(400);
    await complete(123).expect(400);
  });

  it('disconnects and then reports no connection', async () => {
    await complete('haru_cafe').expect(200);
    await disconnect().expect(204);
    await getConnection().expect(404);
    expect(await prisma.instagramConnection.count()).toBe(0);
    // 풀린 아이디는 다른 크리에이터가 연결할 수 있다.
    const other = await seedUser('CREATOR');
    await expect(
      app.get(InstagramService).complete(other, 'haru_cafe'),
    ).resolves.toEqual({ handle: 'haru_cafe', followers: 2100 });
    // 이미 풀렸으면 다시 풀어도 204다.
    await disconnect().expect(204);
  });

  it('lowercases the handle and treats another letter case as the same account', async () => {
    const res = await complete('@Haru_Cafe').expect(200);
    expect((res.body as ConnectionBody).handle).toBe('haru_cafe');
    const other = await seedUser('CREATOR');
    await expect(
      app.get(InstagramService).complete(other, 'HARU_CAFE'),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rejects a handle in a bad format with 400', async () => {
    const res = await complete('haru cafe!').expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(await prisma.instagramConnection.count()).toBe(0);
  });

  it.each(['AWAITING_PAYMENT', 'FUNDED', 'COUNTING', 'HALTED'] as const)(
    'refuses to disconnect while a per-view collaboration is %s',
    async (stage) => {
      await complete('haru_cafe').expect(200);
      await seedCollaboration(stage);
      const res = await disconnect().expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      await getConnection().expect(200);
    },
  );

  it('lets the creator disconnect when no per-view collaboration is in progress', async () => {
    await complete('haru_cafe').expect(200);
    await seedCollaboration('SETTLED');
    await seedCollaboration('CANCELLED');
    // 식사권만 있는 협업은 FUNDED여도 조회수를 읽지 않는다.
    await seedCollaboration('FUNDED', 'NONE');
    await disconnect().expect(204);
  });

  it.each(['AWAITING_PAYMENT', 'COUNTING'] as const)(
    'refuses to switch to another handle while a per-view collaboration is %s',
    async (stage) => {
      await complete('haru_cafe').expect(200);
      await seedCollaboration(stage);
      const res = await complete('haru_two').expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect((await getConnection().expect(200)).body).toMatchObject({
        handle: 'haru_cafe',
      });
    },
  );

  it('lets the creator reconnect the same handle while a per-view collaboration is in progress', async () => {
    await complete('haru_cafe').expect(200);
    await seedCollaboration('COUNTING');
    const before = await prisma.instagramConnection.findUniqueOrThrow({
      where: { creatorId: USER_A },
    });
    await complete('haru_cafe').expect(200);
    const after = await prisma.instagramConnection.findUniqueOrThrow({
      where: { creatorId: USER_A },
    });
    // 토큰을 새로 봉했다(같은 아이디를 다시 연결하는 토큰 갱신).
    expect(after.tokenEnc).not.toBe(before.tokenEnc);
  });

  it('lets the creator switch handle when nothing is in progress', async () => {
    await complete('haru_cafe').expect(200);
    await seedCollaboration('SETTLED');
    await complete('haru_two').expect(200);
    expect((await getConnection().expect(200)).body).toMatchObject({
      handle: 'haru_two',
    });
  });

  it('rejects a personal account with 409 and the guidance sentence', async () => {
    const res = await complete('personal_minji').expect(409);
    expect(codeOf(res)).toBe('CONFLICT');
    expect((res.body as { error: { message: string } }).error.message).toBe(
      '개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요.',
    );
    expect(await prisma.instagramConnection.count()).toBe(0);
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
      await complete('haru_cafe').expect(200);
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
      await complete('haru_cafe').expect(200);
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
      await complete('haru_cafe').expect(200);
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
      await complete('haru_cafe').expect(200);
      const res = await importPosts(['fake-post-1', 'fake-post-99']).expect(
        404,
      );
      expect(codeOf(res)).toBe('NOT_FOUND');
    });

    it('imports posts and the drafts save as they are through PUT /creators/me/featured-posts', async () => {
      await complete('haru_cafe').expect(200);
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
      await complete('haru_cafe').expect(200);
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

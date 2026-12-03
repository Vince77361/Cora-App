import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeStoragePort } from './support/fake-storage.port';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const authC = { Authorization: 'Bearer user-c' };

describe('featured posts', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let storage: FakeStoragePort;

  const setRole = (
    headers: Record<string, string>,
    role: 'STORE' | 'CREATOR',
  ) =>
    request(server).patch('/me/role').set(headers).send({ role }).expect(200);
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;

  // 앱이 하는 대로: POST /uploads/photos로 경로를 받고(PUT은 가짜 저장소가 올린 것으로 본다) 그 경로를 저장 요청에 담는다.
  async function uploadPath(headers = auth): Promise<string> {
    const res = await request(server)
      .post('/uploads/photos')
      .set(headers)
      .send({
        purpose: 'FEATURED_POST',
        contentType: 'image/jpeg',
        sizeBytes: 1000,
      })
      .expect(201);
    return (res.body as { path: string }).path;
  }
  async function gallery(caption: string, headers = auth) {
    return {
      source: 'GALLERY',
      kind: 'PHOTO',
      mediaPath: await uploadPath(headers),
      caption,
    };
  }
  const put = (items: unknown[], headers = auth) =>
    request(server)
      .put('/creators/me/featured-posts')
      .set(headers)
      .send({ items });

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    storage = app.get<FakeStoragePort>(StoragePort);
  });
  beforeEach(async () => {
    // 업로드 주소는 사용자마다 한 시간에 30개까지라, 시험마다 시계를 두 시간 앞으로 보내 한도를 비운다.
    app.get<FakeClock>(Clock).advance(2 * 60 * 60 * 1000);
    await truncateTestDb(prisma);
    await setRole(auth, 'CREATOR');
    await setRole(authB, 'CREATOR');
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects a request with no token', async () => {
    await request(server).get('/creators/me/featured-posts').expect(401);
    await request(server)
      .put('/creators/me/featured-posts')
      .send({ items: [] })
      .expect(401);
  });

  it('issues FEATURED_POST upload paths under featured-posts/<user id>/ only for creators', async () => {
    const path = await uploadPath();
    expect(path.startsWith(`featured-posts/${USER_A}/`)).toBe(true);
    expect(storage.uploadUrlBuckets.at(-1)).toBe('photos');
    await setRole(auth, 'STORE');
    await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send({
        purpose: 'FEATURED_POST',
        contentType: 'image/jpeg',
        sizeBytes: 1000,
      })
      .expect(403);
  });

  it('lets a creator put and get the list in order', async () => {
    expect(
      (
        await request(server)
          .get('/creators/me/featured-posts')
          .set(auth)
          .expect(200)
      ).body,
    ).toEqual([]);

    const saved = await put([
      await gallery('하나'),
      await gallery('둘'),
    ]).expect(200);
    const body = saved.body as {
      id: string;
      position: number;
      caption: string;
      photoUrl: string;
    }[];
    expect(body.map((p) => [p.position, p.caption])).toEqual([
      [1, '하나'],
      [2, '둘'],
    ]);
    expect(body[0].photoUrl).toMatch(
      /^https:\/\/fake-storage\.test\/public\/featured-posts\//,
    );
    const got = await request(server)
      .get('/creators/me/featured-posts')
      .set(auth)
      .expect(200);
    expect(got.body).toEqual(body);

    // 둘째를 앞으로 보내고 첫째를 빼면 둘째가 1번이다. 빈 틈은 생기지 않는다.
    const moved = await put([{ id: body[1].id }]).expect(200);
    expect(
      (moved.body as { id: string; position: number }[]).map((p) => [
        p.id,
        p.position,
      ]),
    ).toEqual([[body[1].id, 1]]);
    expect(
      await prisma.featuredPost.count({ where: { deletedAt: null } }),
    ).toBe(1);
    expect(await prisma.featuredPost.count()).toBe(2);
  });

  it('rejects a fourth post with 400', async () => {
    const four = [
      await gallery('1'),
      await gallery('2'),
      await gallery('3'),
      await gallery('4'),
    ];
    const res = await put(four).expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    await put(four.slice(0, 3)).expect(200);
  });

  it('rejects a caption over 40 characters, a gallery video and a gallery post without a caption', async () => {
    await put([await gallery('가'.repeat(41))]).expect(400);
    await put([{ ...(await gallery('영상')), kind: 'VIDEO' }]).expect(400);
    await put([await gallery('   ')]).expect(400);
    await put([{ source: 'GALLERY' }]).expect(400);
    expect(await prisma.featuredPost.count()).toBe(0);
  });

  it('keeps the same instagram media id from being featured twice', async () => {
    const insta = async () => ({
      source: 'INSTAGRAM',
      kind: 'PHOTO',
      mediaPath: await uploadPath(),
      caption: '인스타 글',
      instagramMediaId: 'fake-post-1',
    });
    await put([await insta(), await insta()]).expect(400);
    await put([await insta()]).expect(200);
    // 빼면 다시 가져올 수 있다.
    await put([]).expect(200);
    await put([await insta()]).expect(200);
  });

  it('forbids stores and users without a role', async () => {
    await setRole(auth, 'STORE');
    expect(
      codeOf(
        await request(server)
          .get('/creators/me/featured-posts')
          .set(auth)
          .expect(403),
      ),
    ).toBe('FORBIDDEN');
    await put([]).expect(403);
    await prisma.user.update({ where: { id: USER_A }, data: { role: null } });
    await put([]).expect(403);
  });

  it("rejects another creator's upload path with 400", async () => {
    const foreign = await uploadPath(authB);
    expect(foreign.startsWith(`featured-posts/${OTHER}/`)).toBe(true);
    const res = await put([
      {
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: foreign,
        caption: '남의 사진',
      },
    ]).expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    // 다른 폴더(카드 사진)의 내 경로도 못 쓴다.
    await put([
      {
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: `creator-cards/${USER_A}/${randomUUID()}.jpg`,
        caption: '다른 폴더',
      },
    ]).expect(400);
    expect(await prisma.featuredPost.count()).toBe(0);
  });

  it("returns 404 for another creator's post id", async () => {
    const theirs = await put([await gallery('남의 것', authB)], authB).expect(
      200,
    );
    const id = (theirs.body as { id: string }[])[0].id;
    const res = await put([{ id }]).expect(404);
    expect(codeOf(res)).toBe('NOT_FOUND');
    // 남의 게시물은 그대로다.
    expect(
      await prisma.featuredPost.count({
        where: { creatorId: OTHER, deletedAt: null },
      }),
    ).toBe(1);
  });

  it('rejects an unknown body shape', async () => {
    await request(server)
      .put('/creators/me/featured-posts')
      .set(auth)
      .send({})
      .expect(400);
    await put([{ id: 'not-a-uuid' }]).expect(400);
  });

  it('shows the first post on the profile card copy used by hearts', async () => {
    await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', regionSido: '서울특별시' })
      .expect(200);
    await put([await gallery('첫 장')]).expect(200);
    const profile = await request(server)
      .get('/creators/me')
      .set(auth)
      .expect(200);
    expect(profile.body).toMatchObject({ cardHeadline: '첫 장' });
  });
  describe('gallery videos', () => {
    // 앱이 하는 대로: POST /uploads/featured-video로 경로를 받고, 이어 올리기를 마친 것으로 가짜 저장소에 심는다.
    async function videoPath(
      headers = auth,
      sizeBytes = 5_000_000,
    ): Promise<string> {
      const res = await request(server)
        .post('/uploads/featured-video')
        .set(headers)
        .send({ contentType: 'video/mp4', sizeBytes })
        .expect(201);
      const path = (res.body as { path: string }).path;
      storage.markUploaded(path, sizeBytes, 'video/mp4');
      return path;
    }
    async function video(caption: string, headers = auth) {
      const poster = await uploadPath(headers);
      return {
        source: 'GALLERY',
        kind: 'VIDEO',
        mediaPath: poster,
        thumbnailPath: poster,
        videoPath: await videoPath(headers),
        durationSec: 12,
        caption,
      };
    }

    it('saves a gallery video post with its poster and duration', async () => {
      const item = await video('영상 한 줄');
      const saved = await put([item]).expect(200);
      const [post] = saved.body as {
        kind: string;
        videoUrl: string | null;
        durationSec: number | null;
        underReview: boolean;
        photoUrl: string;
        hidden: boolean;
      }[];
      expect(post).toMatchObject({
        kind: 'VIDEO',
        durationSec: 12,
        underReview: false,
        hidden: false,
        videoUrl: storage.publicUrl(item.videoPath, 'portfolio'),
        photoUrl: storage.publicUrl(item.thumbnailPath),
      });
      const row = await prisma.featuredPost.findFirstOrThrow();
      expect(row).toMatchObject({
        videoPath: item.videoPath,
        durationSec: 12,
        hiddenAt: null,
      });
      const got = await request(server)
        .get('/creators/me/featured-posts')
        .set(auth)
        .expect(200);
      expect(got.body).toEqual(saved.body);
    });

    it('rejects a gallery video without a poster or with 61 seconds', async () => {
      const noPoster = { ...(await video('포스터 없음')), thumbnailPath: null };
      await put([noPoster]).expect(400);
      const tooLong = await put([
        { ...(await video('61초')), durationSec: 61 },
      ]).expect(400);
      expect(
        (tooLong.body as { error: { message: string } }).error.message,
      ).toBe('60초가 넘는 영상은 올릴 수 없어요.');
      expect(await prisma.featuredPost.count()).toBe(0);
    });

    it('rejects a video path under another creator id with 403', async () => {
      const foreign = { ...(await video('남의 영상')) };
      foreign.videoPath = await videoPath(authB);
      expect(foreign.videoPath.startsWith(`featured-videos/${OTHER}/`)).toBe(
        true,
      );
      const res = await put([foreign]).expect(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
      expect(await prisma.featuredPost.count()).toBe(0);
    });

    it('returns 400 when the uploaded video file is missing or too big', async () => {
      const missing = {
        ...(await video('없는 파일')),
        videoPath: `featured-videos/${USER_A}/${randomUUID()}.mp4`,
      };
      const res = await put([missing]).expect(400);
      expect((res.body as { error: { message: string } }).error.message).toBe(
        '파일을 찾을 수 없어요.',
      );
      const big = { ...(await video('너무 큼')) };
      storage.markUploaded(big.videoPath, 104857600 + 1, 'video/mp4');
      const tooBig = await put([big]).expect(400);
      expect(
        (tooBig.body as { error: { message: string } }).error.message,
      ).toBe('영상이 너무 커요. 100MB 이하로 골라 주세요.');
    });

    it('removes the video file of a dropped gallery video post', async () => {
      const keep = await video('남김');
      const drop = await video('뺌');
      const saved = await put([keep, drop]).expect(200);
      const [first] = saved.body as { id: string }[];
      storage.removed.length = 0;
      await put([{ id: first.id }]).expect(200);
      expect(storage.removed).toEqual([
        { bucket: 'portfolio', paths: [drop.videoPath] },
      ]);
    });

    describe('re-adding the media of a hidden post', () => {
      const HIDDEN_AT = new Date('2026-12-04T00:00:00.000Z');
      const messageOf = (res: request.Response) =>
        (res.body as { error: { message: string } }).error.message;
      const hide = (id: string) =>
        prisma.featuredPost.update({
          where: { id },
          data: { hiddenAt: HIDDEN_AT },
        });
      const hiddenAtOf = async (id: string) =>
        (await prisma.featuredPost.findUniqueOrThrow({ where: { id } }))
          .hiddenAt;

      it('refuses the same photo as a new post while the old post is still in the list', async () => {
        const hiddenItem = await gallery('가져다 쓴 사진');
        const saved = await put([hiddenItem, await gallery('둘째')]).expect(
          200,
        );
        const [first, second] = saved.body as { id: string }[];
        await hide(first.id);

        const res = await put([
          { id: second.id },
          { ...hiddenItem, caption: '다시' },
        ]).expect(409);

        expect(codeOf(res)).toBe('CONFLICT');
        expect(messageOf(res)).toBe('확인 중인 콘텐츠는 다시 올릴 수 없어요.');
        // 아무것도 바뀌지 않았다: 숨긴 게시물은 그대로 살아 있고 숨김도 그대로다.
        expect(await hiddenAtOf(first.id)).toEqual(HIDDEN_AT);
        expect(
          await prisma.featuredPost.count({ where: { deletedAt: null } }),
        ).toBe(2);
      });

      it('refuses the same photo or video as a new post after the hidden post was dropped', async () => {
        const photo = await gallery('사진');
        const clip = await video('영상');
        const saved = await put([photo, clip]).expect(200);
        const [first, second] = saved.body as { id: string }[];
        await hide(first.id);
        await hide(second.id);
        // 숨긴 게시물을 목록에서 빼도 지운 행의 숨김은 남는다.
        await put([]).expect(200);
        expect(await hiddenAtOf(first.id)).toEqual(HIDDEN_AT);

        // 빠진 영상 파일은 저장소에서 지워지지만, 지우기는 커밋 뒤의 비필수 작업이라 실패해 파일이 남은 경우를 흉내 낸다.
        storage.markUploaded(clip.videoPath, 5_000_000, 'video/mp4');

        await put([{ ...photo, caption: '사진 다시' }]).expect(409);
        await put([{ ...clip, caption: '영상 다시' }]).expect(409);
        // 영상은 첫 화면 그림이 달라도 같은 영상 파일이면 같은 콘텐츠다.
        const newPoster = await uploadPath();
        await put([
          { ...clip, mediaPath: newPoster, thumbnailPath: newPoster },
        ]).expect(409);

        expect(
          await prisma.featuredPost.count({ where: { deletedAt: null } }),
        ).toBe(0);
        // 다른 파일은 새로 올릴 수 있다.
        await put([await gallery('새 사진')]).expect(200);
      });

      it('keeps the hidden time when the owner keeps and reorders the post', async () => {
        const saved = await put([
          await gallery('하나'),
          await gallery('둘'),
        ]).expect(200);
        const [first, second] = saved.body as { id: string }[];
        await hide(first.id);

        await put([{ id: second.id }, { id: first.id }]).expect(200);
        await put([{ id: first.id }]).expect(200);

        expect(await hiddenAtOf(first.id)).toEqual(HIDDEN_AT);
      });

      it('lets the owner re-add the media once the operator has lifted the hiding', async () => {
        const photo = await gallery('사진');
        const saved = await put([photo]).expect(200);
        const [first] = saved.body as { id: string }[];
        await hide(first.id);
        await put([]).expect(200);
        await put([photo]).expect(409);

        await prisma.featuredPost.update({
          where: { id: first.id },
          data: { hiddenAt: null },
        });
        const again = await put([photo]).expect(200);

        const [post] = again.body as { underReview: boolean }[];
        expect(post.underReview).toBe(false);
      });
    });
  });

  it('hides a post with hidden_at from the public profile and cards but shows it to its owner as under review', async () => {
    await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', regionSido: '서울특별시' })
      .expect(200);
    const saved = await put([
      await gallery('첫 장'),
      await gallery('둘째'),
    ]).expect(200);
    const [first, second] = saved.body as { id: string }[];

    // 열람자는 공개된 가게의 사장님이다.
    await setRole(authC, 'STORE');
    await prisma.store.create({
      data: {
        ownerId: STRANGER,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '한그릇 라멘',
        industry: 'FOOD_CAFE',
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        defaultFormat: 'REELS',
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
    const openProfile = () =>
      request(server).get(`/creators/${USER_A}/profile`).set(authC).expect(200);
    const before = (await openProfile()).body as { posts: { id: string }[] };
    expect(before.posts.map((p) => p.id)).toEqual([first.id, second.id]);

    await prisma.featuredPost.update({
      where: { id: first.id },
      data: { hiddenAt: new Date('2026-12-04T00:00:00Z') },
    });

    const after = (await openProfile()).body as {
      posts: { id: string; underReview: boolean }[];
    };
    expect(after.posts.map((p) => [p.id, p.underReview])).toEqual([
      [second.id, false],
    ]);
    // 본인 목록에는 그대로 있고 확인 중으로 표시된다.
    const mine = await request(server)
      .get('/creators/me/featured-posts')
      .set(auth)
      .expect(200);
    expect(
      (mine.body as { id: string; underReview: boolean }[]).map((p) => [
        p.id,
        p.underReview,
      ]),
    ).toEqual([
      [first.id, true],
      [second.id, false],
    ]);
    // 하트 사본이 읽는 첫 장도 숨긴 게시물을 건너뛴다.
    const profile = await request(server)
      .get('/creators/me')
      .set(auth)
      .expect(200);
    expect(profile.body).toMatchObject({ cardHeadline: '둘째' });
    // 숨긴 게시물을 그대로 다시 보내도(순서 바꾸기) 숨김은 풀리지 않는다.
    const kept = await put([{ id: second.id }, { id: first.id }]).expect(200);
    expect(
      (kept.body as { id: string; underReview: boolean }[]).map((p) => [
        p.id,
        p.underReview,
      ]),
    ).toEqual([
      [second.id, false],
      [first.id, true],
    ]);
  });
});

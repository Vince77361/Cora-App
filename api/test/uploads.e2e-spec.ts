import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeStoragePort } from './support/fake-storage.port';
import { USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const MB5 = 5 * 1024 * 1024;

describe('uploads', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let storage: FakeStoragePort;

  const body = (over: Record<string, unknown> = {}) => ({
    purpose: 'STORE_COVER',
    contentType: 'image/jpeg',
    sizeBytes: 1024,
    ...over,
  });
  const setRole = (role: 'STORE' | 'CREATOR') =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await truncateTestDb(prisma);
    app = await createTestApp();
    server = httpOf(app);
    storage = app.get<FakeStoragePort>(StoragePort);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    storage.uploadUrlPaths.length = 0;
    storage.uploadUrlBuckets.length = 0;
  });

  it('rejects a request with no token', async () => {
    await request(server).post('/uploads/photos').send(body()).expect(401);
  });

  it('issues an upload url and a path under the caller id for a store cover', async () => {
    await setRole('STORE');
    const res = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body())
      .expect(201);
    const { uploadUrl, path } = res.body as { uploadUrl: string; path: string };
    expect(path.startsWith(`stores/${USER_A}/`)).toBe(true);
    expect(path.endsWith('.jpg')).toBe(true);
    expect(uploadUrl).toContain(path);
    expect(Object.keys(res.body as object).sort()).toEqual([
      'path',
      'uploadUrl',
    ]);
  });

  it('rejects a content type that is not jpeg, png or heic', async () => {
    await setRole('STORE');
    const res = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ contentType: 'image/gif' }))
      .expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(storage.uploadUrlPaths).toHaveLength(0);
  });

  it('rejects a file larger than 5MB and accepts exactly 5MB', async () => {
    await setRole('STORE');
    const big = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ sizeBytes: MB5 + 1 }))
      .expect(400);
    expect(codeOf(big)).toBe('VALIDATION_FAILED');
    await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ sizeBytes: MB5 }))
      .expect(201);
  });

  it('rejects a non-integer size and an unknown purpose', async () => {
    await setRole('STORE');
    await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ sizeBytes: 1.5 }))
      .expect(400);
    await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'AVATAR' }))
      .expect(400);
  });

  it('rejects fields that are not in the DTO', async () => {
    await setRole('STORE');
    await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ path: 'stores/other/x.jpg' }))
      .expect(400);
  });

  it('requires the STORE role for a store cover', async () => {
    await setRole('CREATOR');
    const res = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body())
      .expect(403);
    expect(codeOf(res)).toBe('FORBIDDEN');
    expect(storage.uploadUrlPaths).toHaveLength(0);
  });

  it('requires the CREATOR role for a creator photo', async () => {
    await setRole('STORE');
    const res = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'CREATOR_PHOTO' }))
      .expect(403);
    expect(codeOf(res)).toBe('FORBIDDEN');
    await setRole('CREATOR');
    const ok = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'CREATOR_PHOTO', contentType: 'image/heic' }))
      .expect(201);
    const path = (ok.body as { path: string }).path;
    expect(path.startsWith(`creators/${USER_A}/`)).toBe(true);
    expect(path.endsWith('.heic')).toBe(true);
  });

  it('issues a public bucket creator-cards path for a creator card photo and requires the CREATOR role', async () => {
    await setRole('STORE');
    const denied = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'CREATOR_CARD' }))
      .expect(403);
    expect(codeOf(denied)).toBe('FORBIDDEN');
    await setRole('CREATOR');
    const ok = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'CREATOR_CARD' }))
      .expect(201);
    const path = (ok.body as { path: string }).path;
    expect(path.startsWith(`creator-cards/${USER_A}/`)).toBe(true);
    expect(storage.uploadUrlBuckets).toEqual(['photos']);
  });

  it('rejects the retired brand photo purpose', async () => {
    // 광고주 통합으로 브랜드 프로필 사진은 없다: 어느 역할이든 목적 자체가 입력 오류다.
    for (const role of ['STORE', 'CREATOR'] as const) {
      await setRole(role);
      const res = await request(server)
        .post('/uploads/photos')
        .set(auth)
        .send(body({ purpose: 'BRAND_PHOTO' }))
        .expect(400);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
    }
    expect(storage.uploadUrlPaths).toHaveLength(0);
  });

  it('issues a private bucket upload url under the creator id for a view evidence capture', async () => {
    await setRole('CREATOR');
    const res = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'VIEW_EVIDENCE' }))
      .expect(201);
    const { uploadUrl, path } = res.body as { uploadUrl: string; path: string };
    expect(path.startsWith(`evidence/${USER_A}/`)).toBe(true);
    expect(path.endsWith('.jpg')).toBe(true);
    // 캡처는 공개 버킷(photos)이 아니라 비공개 버킷(evidence)에 올라간다.
    expect(storage.uploadUrlBuckets).toEqual(['evidence']);
    expect(uploadUrl).toContain('/evidence/');
  });

  it('keeps store covers and creator photos in the public bucket', async () => {
    await setRole('STORE');
    await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body())
      .expect(201);
    expect(storage.uploadUrlBuckets).toEqual(['photos']);
  });

  it('requires the CREATOR role for a view evidence capture', async () => {
    await setRole('STORE');
    const res = await request(server)
      .post('/uploads/photos')
      .set(auth)
      .send(body({ purpose: 'VIEW_EVIDENCE' }))
      .expect(403);
    expect(codeOf(res)).toBe('FORBIDDEN');
    expect(storage.uploadUrlPaths).toHaveLength(0);
  });

  describe('POST /uploads/featured-video', () => {
    const video = (over: Record<string, unknown> = {}) => ({
      contentType: 'video/mp4',
      sizeBytes: 5_000_000,
      ...over,
    });
    const MB100 = 100 * 1024 * 1024;

    it('rejects a request with no token', async () => {
      await request(server)
        .post('/uploads/featured-video')
        .send(video())
        .expect(401);
    });

    it('issues a resumable featured video upload under the caller id', async () => {
      await setRole('CREATOR');
      const res = await request(server)
        .post('/uploads/featured-video')
        .set(auth)
        .send(video())
        .expect(201);
      const target = res.body as {
        path: string;
        endpoint: string;
        token: string;
        expiresAt: string;
      };
      expect(target.path).toMatch(
        new RegExp(`^featured-videos/${USER_A}/[0-9a-f-]{36}\\.mp4$`),
      );
      expect(target.endpoint).toContain(`/sign/portfolio/${target.path}`);
      expect(Object.keys(target).sort()).toEqual([
        'endpoint',
        'expiresAt',
        'path',
        'token',
      ]);
      expect(Number.isNaN(Date.parse(target.expiresAt))).toBe(false);
    });

    it('rejects a 100MB + 1 byte video and accepts exactly 100MB', async () => {
      await setRole('CREATOR');
      await request(server)
        .post('/uploads/featured-video')
        .set(auth)
        .send(video({ sizeBytes: MB100 + 1 }))
        .expect(400);
      await request(server)
        .post('/uploads/featured-video')
        .set(auth)
        .send(video({ sizeBytes: MB100 }))
        .expect(201);
    });

    it('rejects a content type other than video/mp4', async () => {
      await setRole('CREATOR');
      await request(server)
        .post('/uploads/featured-video')
        .set(auth)
        .send(video({ contentType: 'video/quicktime' }))
        .expect(400);
    });

    it('rejects a featured video upload for a store', async () => {
      await setRole('STORE');
      const res = await request(server)
        .post('/uploads/featured-video')
        .set(auth)
        .send(video())
        .expect(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
    });
  });
});

// 한도 상태는 앱(모듈)마다 따로이므로, 위 테스트와 섞이지 않게 새 앱으로 확인한다.
describe('uploads rate limit', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await truncateTestDb(prisma);
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('answers 429 RATE_LIMITED on the 31st request within an hour', async () => {
    const server = httpOf(app);
    await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'STORE' })
      .expect(200);
    const send = () =>
      request(server).post('/uploads/photos').set(auth).send({
        purpose: 'STORE_COVER',
        contentType: 'image/jpeg',
        sizeBytes: 1024,
      });
    for (let i = 0; i < 30; i++) await send().expect(201);
    const res = await send().expect(429);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      'RATE_LIMITED',
    );
  });
});

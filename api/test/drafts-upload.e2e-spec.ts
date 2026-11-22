import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/common/clock';
import { StoragePort } from '../src/integrations/storage/storage.port';
import { createTestApp, httpOf } from './helpers/create-test-app';
import {
  authBrand,
  authCreator,
  authStranger,
  ContractedOptions,
  createContractedBrandCollaboration,
} from './helpers/contracted-collaboration';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeStoragePort } from './support/fake-storage.port';

jest.setTimeout(60000);

const NOON = new Date('2026-11-11T03:00:00.000Z');
const SCENES = ['세안', '옷 고르기', '주얼리 착용'];
const VIDEO = { contentType: 'video/mp4', sizeBytes: 30_000_000 };
const REEL = { pieces: [{ pieceIndex: 1, durationSec: 20, files: [VIDEO] }] };

interface UploadBody {
  draftId: string;
  version: number;
  uploads: {
    fileId: string;
    path: string;
    endpoint: string;
    token: string;
    expiresAt: string;
  }[];
}
interface OverviewBody {
  format: string;
  pieces: number;
  maxVersions: number;
  usedVersions: number;
  exhausted: boolean;
  canUpload: boolean;
  canAllowExtra: boolean;
  uploading: { draftId: string; version: number; createdAt: string } | null;
  versions: { id: string; version: number; fileCodes: string[] }[];
}

describe('draft upload', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let storage: FakeStoragePort;

  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const create = (id: string, body: unknown = REEL, auth = authCreator) =>
    request(server)
      .post(`/collaborations/${id}/drafts`)
      .set(auth)
      .send(body as object);
  const overview = (id: string, auth = authCreator) =>
    request(server).get(`/collaborations/${id}/drafts`).set(auth);
  const contracted = (opts: ContractedOptions = {}) =>
    createContractedBrandCollaboration(app, prisma, opts);
  // 기획 방향을 브랜드에 검토 요청해 GUIDED로 올린다.
  const guided = async (opts: ContractedOptions = {}) => {
    const made = await contracted(opts);
    await request(server)
      .post(`/collaborations/${made.id}/guide/review-request`)
      .set(authCreator)
      .send({ scenes: SCENES })
      .expect(200);
    return made;
  };
  const stageOf = async (id: string) =>
    (await prisma.collaboration.findUniqueOrThrow({ where: { id } })).stage;

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    storage = app.get<FakeStoragePort>(StoragePort);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
    storage.removed.length = 0;
    storage.resumableUploads.length = 0;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('refuses a draft before the guide review is requested, even with a private draft saved', async () => {
    const { id } = await contracted();
    await request(server)
      .put(`/collaborations/${id}/guide`)
      .set(authCreator)
      .send({ scenes: SCENES })
      .expect(200);
    const res = await create(id).expect(409);
    expect(messageOf(res)).toBe(
      '기획 방향을 브랜드에 먼저 검토 요청해 주세요.',
    );
    expect(await prisma.draftVersion.count()).toBe(0);
  });

  it('creates v1 with one resumable token per file', async () => {
    const { id } = await guided();
    const res = await create(id).expect(201);
    const body = res.body as UploadBody;
    expect(body.version).toBe(1);
    expect(body.uploads).toHaveLength(1);
    expect(body.uploads[0].path).toMatch(
      new RegExp(`^${id}/v1/p1/1-[0-9a-f-]{36}\\.mp4$`),
    );
    expect(body.uploads[0].expiresAt).toBe('2026-11-11T05:00:00.000Z');
    expect(storage.resumableUploads).toHaveLength(1);
    const files = await prisma.draftFile.findMany();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      id: body.uploads[0].fileId,
      path: body.uploads[0].path,
      sizeBytes: 30_000_000,
    });
    // 올리는 중에는 파일 번호가 없다.
    expect((await prisma.draftPiece.findMany())[0].fileCode).toBeNull();
    expect(await stageOf(id)).toBe('GUIDED');
  });

  it('keeps every piece collaboration id equal to its version collaboration id', async () => {
    const { id } = await guided({ format: 'CARD_NEWS', pieces: 2 });
    const photo = { contentType: 'image/jpeg', sizeBytes: 1_000_000 };
    await create(id, {
      pieces: [
        { pieceIndex: 1, files: [photo, photo] },
        { pieceIndex: 2, files: [photo] },
      ],
    }).expect(201);
    const pieces = await prisma.draftPiece.findMany({
      include: { draftVersion: true },
    });
    expect(pieces).toHaveLength(2);
    for (const piece of pieces) {
      expect(piece.collaborationId).toBe(piece.draftVersion.collaborationId);
    }
    expect(await prisma.draftFile.count()).toBe(3);
  });

  it('rejects a declared video over 300MB and a wrong piece count', async () => {
    const { id } = await guided();
    const big = await create(id, {
      pieces: [
        {
          pieceIndex: 1,
          durationSec: 20,
          files: [{ contentType: 'video/mp4', sizeBytes: 314_572_801 }],
        },
      ],
    }).expect(400);
    expect(messageOf(big)).toBe('300MB가 넘는 영상은 올릴 수 없어요.');
    await create(id, { pieces: [] }).expect(400);
    await create(id, {
      pieces: [
        { pieceIndex: 1, durationSec: 20, files: [VIDEO] },
        { pieceIndex: 2, durationSec: 20, files: [VIDEO] },
      ],
    }).expect(400);
    expect(await prisma.draftVersion.count()).toBe(0);
  });

  it('replaces an abandoned upload without skipping a version number', async () => {
    const { id } = await guided();
    const first = (await create(id).expect(201)).body as UploadBody;
    const second = (await create(id).expect(201)).body as UploadBody;
    expect(second.version).toBe(1);
    expect(second.draftId).not.toBe(first.draftId);
    const rows = await prisma.draftVersion.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((r) => r.status)).toEqual(['ABANDONED', 'UPLOADING']);
    expect(storage.removed).toEqual([
      { bucket: 'drafts', paths: [first.uploads[0].path] },
    ]);
  });

  it('refuses new drafts after approval', async () => {
    const { id } = await guided();
    await prisma.collaboration.update({
      where: { id },
      data: { stage: 'APPROVED' },
    });
    const res = await create(id).expect(409);
    expect(messageOf(res)).toBe('게시가 승인된 뒤에는 초안을 올릴 수 없어요.');
  });

  it('refuses new drafts while a direction revision request is pending', async () => {
    const { id } = await guided({ revisionScope: 'GUIDE_1' });
    await request(server)
      .post(`/collaborations/${id}/guide/revision-request`)
      .set(authBrand)
      .expect(200);
    const res = await create(id).expect(409);
    expect(messageOf(res)).toBe(
      '기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.',
    );
  });

  it('answers 403 to the brand and 404 to a stranger', async () => {
    const { id } = await guided();
    expect(codeOf(await create(id, REEL, authBrand).expect(403))).toBe(
      'FORBIDDEN',
    );
    await create(id, REEL, authStranger).expect(404);
    await overview(id, authStranger).expect(404);
    expect(await prisma.draftVersion.count()).toBe(0);
  });

  it('reissues tokens for an uploading version and abandons it on request', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const made = (await create(id).expect(201)).body as UploadBody;
    clock.advance(3 * 60 * 60 * 1000);
    const again = (
      await request(server)
        .post(`/drafts/${made.draftId}/upload-tokens`)
        .set(authCreator)
        .expect(200)
    ).body as UploadBody;
    expect(again.uploads[0].path).toBe(made.uploads[0].path);
    expect(again.uploads[0].expiresAt).toBe('2026-11-11T08:00:00.000Z');
    await request(server)
      .post(`/drafts/${made.draftId}/upload-tokens`)
      .set(authBrand)
      .expect(403);
    await request(server)
      .post(`/drafts/${made.draftId}/upload-tokens`)
      .set(authStranger)
      .expect(404);
    await request(server)
      .delete(`/drafts/${made.draftId}`)
      .set(authBrand)
      .expect(403);
    await request(server)
      .delete(`/drafts/${made.draftId}`)
      .set(authCreator)
      .expect(204);
    expect(storage.removed).toHaveLength(1);
    await request(server)
      .delete(`/drafts/${made.draftId}`)
      .set(authCreator)
      .expect(409);
    await request(server)
      .post(`/drafts/${made.draftId}/upload-tokens`)
      .set(authCreator)
      .expect(409);
    expect((await overview(id).expect(200)).body).toMatchObject({
      uploading: null,
    });
  });

  it('hides the uploading version from the brand', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const made = (await create(id).expect(201)).body as UploadBody;
    const creator = (await overview(id).expect(200)).body as OverviewBody;
    expect(creator).toMatchObject({
      format: 'REELS',
      pieces: 1,
      maxVersions: 2,
      usedVersions: 0,
      exhausted: false,
      canUpload: true,
      canAllowExtra: false,
      versions: [],
      uploading: { draftId: made.draftId, version: 1 },
    });
    const brand = (await overview(id, authBrand).expect(200))
      .body as OverviewBody;
    expect(brand.uploading).toBeNull();
    expect(brand.canUpload).toBe(false);
    expect(brand.versions).toEqual([]);
  });
});

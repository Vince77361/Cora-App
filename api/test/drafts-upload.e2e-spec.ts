import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/common/clock';
import { PushPort } from '../src/integrations/push/push.port';
import { StoragePort } from '../src/integrations/storage/storage.port';
import { JobScheduler } from '../src/jobs/job-scheduler';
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
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakePushPort } from './support/fake-push.port';
import { FakeStoragePort } from './support/fake-storage.port';
import { USER_A } from './support/fake-token-verifier';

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
  uploadedFileIds: string[];
}
interface VersionBody {
  id: string;
  collaborationId: string;
  comments: { position: number | null; text: string; mine: boolean }[];
  version: number;
  urlsExpireAt: string | null;
  filesPurged: boolean;
  isLatest: boolean;
  pieces: {
    pieceIndex: number;
    fileCode: string;
    video: { url: string | null; durationSec: number } | null;
    images: (string | null)[];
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
  let push: FakePushPort;
  let scheduler: FakeJobScheduler;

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
    push = app.get<FakePushPort>(PushPort);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
    storage.removed.length = 0;
    storage.resumableUploads.length = 0;
    storage.issuedReadUrls.length = 0;
    push.sent.length = 0;
    scheduler.jobs.length = 0;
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

  it('rejects a blog body with a NUL or other control character with 400 and stores nothing, but keeps line breaks and tabs', async () => {
    const { id } = await guided({ format: 'BLOG', pieces: 1 });
    const photo = { contentType: 'image/jpeg', sizeBytes: 1_000_000 };
    const blog = (bodyText: string) => ({
      pieces: [{ pieceIndex: 1, bodyText, files: [photo] }],
    });
    for (const text of ['본문\u0000 끝', '\u0007벨', '지움\u007f']) {
      const res = await create(id, blog(text)).expect(400);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
      expect(messageOf(res)).toBe('본문에 쓸 수 없는 글자가 들어 있어요.');
    }
    expect(await prisma.draftVersion.count()).toBe(0);
    await create(id, blog('첫 줄\n\t둘째 줄')).expect(201);
    expect(await prisma.draftPiece.count()).toBe(1);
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

  it('answers 404 for a store collaboration on every draft path and stores nothing', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    uploaded(made);
    await prisma.collaboration.update({
      where: { id },
      data: { kind: 'STORE_OFFER' },
    });
    for (const call of [
      () => create(id),
      () => overview(id),
      () => overview(id, authBrand),
      () => complete(made.draftId),
      () =>
        request(server)
          .post(`/drafts/${made.draftId}/upload-tokens`)
          .set(authCreator),
      () => request(server).delete(`/drafts/${made.draftId}`).set(authCreator),
    ]) {
      expect(codeOf(await call().expect(404))).toBe('NOT_FOUND');
    }
    // 올리는 중이던 판본도 그대로다(가게 협업 경로가 판본을 건드리지 못한다).
    expect(
      (
        await prisma.draftVersion.findUniqueOrThrow({
          where: { id: made.draftId },
        })
      ).status,
    ).toBe('UPLOADING');
    expect(await prisma.draftVersion.count()).toBe(1);
  });

  it('keeps one uploading version when two creates run at the same time', async () => {
    const { id } = await guided();
    const results = await Promise.all([create(id), create(id)]);
    // 협업 잠금이 둘을 한 줄로 세운다: 뒤에 온 쪽이 앞의 올리는 중 판본을 버리고 새로 만든다.
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    const rows = await prisma.draftVersion.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((r) => [r.version, r.status]).sort()).toEqual([
      [1, 'ABANDONED'],
      [1, 'UPLOADING'],
    ]);
    const live = rows.find((r) => r.status === 'UPLOADING');
    expect(
      ((await overview(id).expect(200)).body as OverviewBody).uploading
        ?.draftId,
    ).toBe(live?.id);
    // 버려진 판본의 파일은 지워졌고 남은 파일은 살아 있는 판본의 것뿐이다.
    expect(await prisma.draftFile.count()).toBe(2);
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

  it('answers 200 without signing again when the file is already fully uploaded, and complete then succeeds', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    expect(made.uploadedFileIds).toEqual([]);
    // 마지막 조각까지 올라간 뒤(complete 전) 앱이 꺼졌다 돌아와 토큰을 다시 받는 경우.
    storage.markUploaded(made.uploads[0].path, 30_000_000, 'video/mp4');
    storage.resumableUploads.length = 0;
    const again = (
      await request(server)
        .post(`/drafts/${made.draftId}/upload-tokens`)
        .set(authCreator)
        .expect(200)
    ).body as UploadBody;
    expect(again.uploads).toEqual([]);
    expect(again.uploadedFileIds).toEqual([made.uploads[0].fileId]);
    expect(storage.resumableUploads).toHaveLength(0);
    await complete(made.draftId).expect(200);
  });

  it('answers 409 (not 500) when an object larger than declared already exists, and keeps the 300MB line at complete', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    storage.markUploaded(made.uploads[0].path, 400_000_000, 'video/mp4');
    const res = await request(server)
      .post(`/drafts/${made.draftId}/upload-tokens`)
      .set(authCreator)
      .expect(409);
    expect(codeOf(res)).toBe('CONFLICT');
    await complete(made.draftId).expect(409);
  });

  it('refuses to reissue tokens after approval or while a direction revision is pending', async () => {
    const approved = await guided({ revisionScope: 'DRAFT_1' });
    const made = (await create(approved.id).expect(201)).body as UploadBody;
    await prisma.collaboration.update({
      where: { id: approved.id },
      data: { stage: 'APPROVED' },
    });
    storage.resumableUploads.length = 0;
    const res = await request(server)
      .post(`/drafts/${made.draftId}/upload-tokens`)
      .set(authCreator)
      .expect(409);
    expect(messageOf(res)).toBe('게시가 승인된 뒤에는 초안을 올릴 수 없어요.');
    expect(storage.resumableUploads).toHaveLength(0);

    await truncateTestDb(prisma);
    const pending = await guided({ revisionScope: 'GUIDE_1' });
    const uploading = (await create(pending.id).expect(201)).body as UploadBody;
    await request(server)
      .post(`/collaborations/${pending.id}/guide/revision-request`)
      .set(authBrand)
      .expect(200);
    storage.resumableUploads.length = 0;
    const again = await request(server)
      .post(`/drafts/${uploading.draftId}/upload-tokens`)
      .set(authCreator)
      .expect(409);
    expect(messageOf(again)).toBe(
      '기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.',
    );
    expect(storage.resumableUploads).toHaveLength(0);
    // 버리는 길은 그대로 열려 있다.
    await request(server)
      .delete(`/drafts/${uploading.draftId}`)
      .set(authCreator)
      .expect(204);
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

  // ---- 제출 완료와 서명 주소로 보기 ----
  const complete = (draftId: string, auth = authCreator) =>
    request(server).post(`/drafts/${draftId}/complete`).set(auth);
  const getVersion = (draftId: string, auth = authCreator) =>
    request(server).get(`/drafts/${draftId}`).set(auth);
  // 이어 올리기를 마친 것처럼 저장소에 선언한 그대로의 파일을 심는다.
  const uploaded = (made: UploadBody, sizeBytes = 30_000_000) => {
    for (const u of made.uploads)
      storage.markUploaded(u.path, sizeBytes, 'video/mp4');
  };
  const submit = async (id: string) => {
    const made = (await create(id).expect(201)).body as UploadBody;
    uploaded(made);
    const res = await complete(made.draftId).expect(200);
    return { made, body: res.body as VersionBody };
  };

  it('moves GUIDED to REVIEWING when v1 is completed and notifies the brand', async () => {
    const { id } = await guided();
    push.sent.length = 0;
    const made = (await create(id).expect(201)).body as UploadBody;
    uploaded(made);
    const res = await complete(made.draftId).expect(200);
    expect(res.body).toMatchObject({
      id: made.draftId,
      collaborationId: id,
      version: 1,
      filesPurged: false,
      isLatest: true,
      comments: [],
      approval: {
        creatorAdConfirmed: false,
        brandAdConfirmed: false,
        approvedAt: null,
        approvedFileCodes: [],
      },
      // 방금 제출한 판본은 최신이고 검토 중이라 크리에이터도 댓글과 광고 표시 확인을 할 수 있다. 승인은 브랜드만.
      canComment: true,
      canConfirmAd: true,
      canApprove: false,
    });
    expect(await stageOf(id)).toBe('REVIEWING');
    expect(
      await prisma.draftApproval.count({
        where: { draftVersionId: made.draftId },
      }),
    ).toBe(1);
    const sent = push.sent.filter((p) => p.userId === USER_A);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe('하루 한 컵님이 초안 v1을 올렸어요.');
    expect(sent[0].data).toMatchObject({
      targetKind: 'DRAFT_REVIEW',
      targetId: made.draftId,
      role: 'BRAND',
    });
    const job = scheduler
      .pending()
      .find((j) => j.jobKey === `draft-react:${made.draftId}`);
    expect(job).toMatchObject({
      name: 'draft-brand-reminder',
      payload: { collaborationId: id, draftId: made.draftId },
    });
    // 제출 11-11 12:00 KST, 3일 뒤 날짜(11-14)의 10:00 KST.
    expect(job?.runAt.toISOString()).toBe('2026-11-14T01:00:00.000Z');
    const row = await prisma.draftVersion.findUniqueOrThrow({
      where: { id: made.draftId },
    });
    expect(row).toMatchObject({ status: 'SUBMITTED', submittedAt: NOON });
  });

  it('gives every piece a file code on completion and none while uploading', async () => {
    const { id } = await guided({ format: 'CARD_NEWS', pieces: 2 });
    const photo = { contentType: 'image/jpeg', sizeBytes: 1_000_000 };
    const made = (
      await create(id, {
        pieces: [
          { pieceIndex: 1, files: [photo, photo] },
          { pieceIndex: 2, files: [photo] },
        ],
      }).expect(201)
    ).body as UploadBody;
    expect((await prisma.draftPiece.findMany()).map((p) => p.fileCode)).toEqual(
      [null, null],
    );
    for (const u of made.uploads)
      storage.markUploaded(u.path, 1_000_000, 'image/jpeg');
    const body = (await complete(made.draftId).expect(200)).body as VersionBody;
    expect(body.pieces).toHaveLength(2);
    const codes = body.pieces.map((p) => p.fileCode);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z][0-9]{2}$/);
    expect(new Set(codes).size).toBe(2);
    expect(body.pieces[0].images).toHaveLength(2);
    expect(body.pieces[1].images).toHaveLength(1);
    const pieces = await prisma.draftPiece.findMany({
      include: { draftVersion: true },
    });
    for (const piece of pieces) {
      expect(piece.collaborationId).toBe(piece.draftVersion.collaborationId);
    }
  });

  it('never reuses a file code across versions of one collaboration', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_2' });
    const v1 = await submit(id);
    const v2 = await submit(id);
    const v3 = await submit(id);
    const codes = [v1, v2, v3].map((v) => v.body.pieces[0].fileCode);
    expect(new Set(codes).size).toBe(3);
    expect(
      await prisma.draftPiece.count({ where: { fileCode: { not: null } } }),
    ).toBe(3);
  });

  it('keeps REVIEWING and numbers v2 after v1 for DRAFT_1 terms', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const v1 = await submit(id);
    expect(await stageOf(id)).toBe('REVIEWING');
    const v2 = await submit(id);
    expect(v1.body.version).toBe(1);
    expect(v2.body).toMatchObject({ version: 2, isLatest: true });
    expect(await stageOf(id)).toBe('REVIEWING');
    // 이전 판본은 더 이상 최신이 아니고, 그 판본의 반응 알림 작업은 취소된다.
    expect((await getVersion(v1.made.draftId).expect(200)).body).toMatchObject({
      isLatest: false,
    });
    const keys = scheduler.pending().map((j) => j.jobKey);
    expect(keys).not.toContain(`draft-react:${v1.made.draftId}`);
    expect(keys).toContain(`draft-react:${v2.made.draftId}`);
    const overviewBody = (await overview(id).expect(200)).body as OverviewBody;
    expect(overviewBody).toMatchObject({
      usedVersions: 2,
      exhausted: true,
      canUpload: false,
    });
    expect(overviewBody.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(overviewBody.versions[0].fileCodes).toEqual([
      v2.body.pieces[0].fileCode,
    ]);
  });

  it('refuses v2 for GUIDE_1 terms with the exhausted message', async () => {
    const { id } = await guided({ revisionScope: 'GUIDE_1' });
    await submit(id);
    const res = await create(id).expect(409);
    expect(messageOf(res)).toBe(
      '합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.',
    );
    await prisma.collaboration.update({
      where: { id },
      data: { extraRevisionsAllowed: 1 },
    });
    expect(((await create(id).expect(201)).body as UploadBody).version).toBe(2);
  });

  it('refuses to complete while a file is missing or larger than declared', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    // 아직 올라가지 않았다.
    expect(messageOf(await complete(made.draftId).expect(409))).toBe(
      '아직 다 올라가지 않았어요.',
    );
    // 선언(30MB)보다 큰 파일이 올라왔다: 선언만 믿고 300MB를 넘기는 길을 막는다.
    uploaded(made, 400_000_000);
    expect(messageOf(await complete(made.draftId).expect(409))).toBe(
      '아직 다 올라가지 않았어요.',
    );
    // 형식이 다르다.
    storage.markUploaded(made.uploads[0].path, 30_000_000, 'image/png');
    await complete(made.draftId).expect(409);
    const row = await prisma.draftVersion.findUniqueOrThrow({
      where: { id: made.draftId },
    });
    expect(row.status).toBe('UPLOADING');
    expect(await stageOf(id)).toBe('GUIDED');
    expect(await prisma.draftApproval.count()).toBe(0);
    // 제대로 올라가면 이어서 마칠 수 있다.
    uploaded(made);
    await complete(made.draftId).expect(200);
  });

  it('completes only once for two concurrent complete requests', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    uploaded(made);
    const results = await Promise.all([
      complete(made.draftId),
      complete(made.draftId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await prisma.draftVersion.count({ where: { status: 'SUBMITTED' } }),
    ).toBe(1);
    expect(await prisma.draftApproval.count()).toBe(1);
    expect(
      await prisma.draftPiece.count({ where: { fileCode: { not: null } } }),
    ).toBe(1);
  });

  it('refuses to complete after approval and while a direction revision is pending', async () => {
    const approved = await guided();
    const made = (await create(approved.id).expect(201)).body as UploadBody;
    uploaded(made);
    await prisma.collaboration.update({
      where: { id: approved.id },
      data: { stage: 'APPROVED' },
    });
    expect(messageOf(await complete(made.draftId).expect(409))).toBe(
      '게시가 승인된 뒤에는 초안을 올릴 수 없어요.',
    );
    expect(
      (
        await prisma.draftVersion.findUniqueOrThrow({
          where: { id: made.draftId },
        })
      ).status,
    ).toBe('UPLOADING');

    await truncateTestDb(prisma);
    // 방향 수정 요청 전에 이미 올리고 있던 초안이 요청 뒤에 마쳐지는 길도 막는다.
    const pending = await guided({ revisionScope: 'GUIDE_1' });
    const uploading = (await create(pending.id).expect(201)).body as UploadBody;
    uploaded(uploading);
    await request(server)
      .post(`/collaborations/${pending.id}/guide/revision-request`)
      .set(authBrand)
      .expect(200);
    const res = await complete(uploading.draftId).expect(409);
    expect(messageOf(res)).toBe(
      '기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.',
    );
    const row = await prisma.draftVersion.findUniqueOrThrow({
      where: { id: uploading.draftId },
    });
    expect(row.status).toBe('UPLOADING');
    expect(await stageOf(pending.id)).toBe('GUIDED');
    expect(await prisma.draftApproval.count()).toBe(0);
  });

  it('answers 403 to the brand and 404 to a stranger on complete', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    uploaded(made);
    await complete(made.draftId, authBrand).expect(403);
    await complete(made.draftId, authStranger).expect(404);
    await complete('not-a-uuid').expect(404);
    expect(
      (
        await prisma.draftVersion.findUniqueOrThrow({
          where: { id: made.draftId },
        })
      ).status,
    ).toBe('UPLOADING');
  });

  it('signs read urls for one hour and only for the two parties', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    storage.issuedReadUrls.length = 0;
    // 제3자는 404이고 서명 주소가 만들어지지 않는다.
    await getVersion(made.draftId, authStranger).expect(404);
    expect(storage.issuedReadUrls).toHaveLength(0);

    const creator = (await getVersion(made.draftId).expect(200))
      .body as VersionBody;
    const brand = (await getVersion(made.draftId, authBrand).expect(200))
      .body as VersionBody;
    expect(storage.issuedReadUrls).toHaveLength(2);
    for (const issued of storage.issuedReadUrls) {
      expect(issued).toMatchObject({
        bucket: 'drafts',
        path: made.uploads[0].path,
        ttlSec: 3600,
      });
    }
    expect(creator.urlsExpireAt).toBe('2026-11-11T04:00:00.000Z');
    expect(brand.pieces[0].video).toMatchObject({ durationSec: 20 });
    expect(brand.pieces[0].video?.url).toContain(made.uploads[0].path);
    // 서명 주소는 1시간 뒤 만료된다.
    expect(storage.issuedReadUrls[0].expiresAt.getTime() - NOON.getTime()).toBe(
      3_600_000,
    );
  });

  it('returns null urls for purged files but keeps the file code and the comments', async () => {
    const { id } = await guided();
    const { made, body } = await submit(id);
    await prisma.draftComment.create({
      data: {
        draftVersionId: made.draftId,
        pieceIndex: 1,
        authorId: USER_A,
        positionKind: 'SECOND',
        position: 5,
        text: '로고가 잘 보이게',
      },
    });
    await prisma.draftVersion.update({
      where: { id: made.draftId },
      data: { filesPurgedAt: NOON },
    });
    storage.issuedReadUrls.length = 0;
    const res = (await getVersion(made.draftId, authBrand).expect(200))
      .body as VersionBody;
    expect(res.filesPurged).toBe(true);
    expect(res.urlsExpireAt).toBeNull();
    expect(res.pieces[0].video).toEqual({ url: null, durationSec: 20 });
    expect(res.pieces[0].fileCode).toBe(body.pieces[0].fileCode);
    expect(storage.issuedReadUrls).toHaveLength(0);
    // 정리는 파일만 지운다. 댓글은 응답에도 그대로 실린다(주소는 null인데 댓글은 보인다).
    expect(
      await prisma.draftComment.count({
        where: { draftVersionId: made.draftId },
      }),
    ).toBe(1);
    expect(res.comments).toEqual([
      expect.objectContaining({
        position: 5,
        text: '로고가 잘 보이게',
        // 댓글 작성자(USER_A)가 브랜드이고 읽는 쪽도 브랜드다.
        mine: true,
      }),
    ]);
  });

  it('hides the uploading version from both parties on the version read', async () => {
    const { id } = await guided();
    const made = (await create(id).expect(201)).body as UploadBody;
    await getVersion(made.draftId, authBrand).expect(404);
    await getVersion(made.draftId).expect(404);
  });

  it('shows guideShared and latestDraftVersion on the collaboration', async () => {
    const { id } = await contracted();
    const read = async (auth = authCreator) =>
      (await request(server).get(`/collaborations/${id}`).set(auth).expect(200))
        .body as { guideShared: boolean; latestDraftVersion: number | null };
    expect(await read()).toMatchObject({
      guideShared: false,
      latestDraftVersion: null,
    });
    await request(server)
      .put(`/collaborations/${id}/guide`)
      .set(authCreator)
      .send({ scenes: SCENES })
      .expect(200);
    // 나만 보는 초안 저장은 검토 요청이 아니다.
    expect(await read()).toMatchObject({ guideShared: false });
    await request(server)
      .post(`/collaborations/${id}/guide/review-request`)
      .set(authCreator)
      .send({ scenes: SCENES })
      .expect(200);
    expect(await read(authBrand)).toMatchObject({
      guideShared: true,
      latestDraftVersion: null,
    });
    await submit(id);
    expect(await read()).toMatchObject({
      guideShared: true,
      latestDraftVersion: 1,
    });
    expect(await read(authBrand)).toMatchObject({ latestDraftVersion: 1 });
  });
});

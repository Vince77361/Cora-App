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
import { USER_A, OTHER } from './support/fake-token-verifier';

jest.setTimeout(60000);

const NOON = new Date('2026-11-11T03:00:00.000Z');
const SCENES = ['세안', '옷 고르기', '주얼리 착용'];
const VIDEO = { contentType: 'video/mp4', sizeBytes: 30_000_000 };
const PHOTO = { contentType: 'image/jpeg', sizeBytes: 1_000_000 };
const REEL = { pieces: [{ pieceIndex: 1, durationSec: 20, files: [VIDEO] }] };

interface UploadBody {
  draftId: string;
  version: number;
  uploads: { fileId: string; path: string }[];
}
interface CommentBody {
  id: string;
  pieceIndex: number;
  positionKind: string;
  position: number | null;
  authorRole: string;
  authorName: string;
  mine: boolean;
  text: string;
  createdAt: string;
}
interface VersionBody {
  id: string;
  version: number;
  isLatest: boolean;
  filesPurged: boolean;
  pieces: {
    fileCode: string;
    video: { url: string | null } | null;
    images: (string | null)[];
  }[];
  comments: CommentBody[];
  approval: {
    creatorAdConfirmed: boolean;
    brandAdConfirmed: boolean;
    approvedAt: string | null;
    approvedFileCodes: string[];
  };
  canComment: boolean;
  canConfirmAd: boolean;
  canApprove: boolean;
}

describe('draft review: comments and ad disclosure', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let storage: FakeStoragePort;
  let push: FakePushPort;
  let scheduler: FakeJobScheduler;

  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const contracted = (opts: ContractedOptions = {}) =>
    createContractedBrandCollaboration(app, prisma, opts);
  const guided = async (opts: ContractedOptions = {}) => {
    const made = await contracted(opts);
    await request(server)
      .post(`/collaborations/${made.id}/guide/review-request`)
      .set(authCreator)
      .send({ scenes: SCENES })
      .expect(200);
    return made;
  };
  // 초안을 올려 제출까지 마친다. 형식에 맞는 파일 선언을 쓴다.
  const submit = async (
    id: string,
    body: unknown = REEL,
    contentType = 'video/mp4',
    sizeBytes = 30_000_000,
  ) => {
    const made = (
      await request(server)
        .post(`/collaborations/${id}/drafts`)
        .set(authCreator)
        .send(body as object)
        .expect(201)
    ).body as UploadBody;
    for (const u of made.uploads) {
      storage.markUploaded(u.path, sizeBytes, contentType);
    }
    const res = await request(server)
      .post(`/drafts/${made.draftId}/complete`)
      .set(authCreator)
      .expect(200);
    return { made, body: res.body as VersionBody };
  };
  const comment = (draftId: string, body: unknown, auth = authCreator) =>
    request(server)
      .post(`/drafts/${draftId}/comments`)
      .set(auth)
      .send(body as object);
  const at = (position: number, text = '로고가 잘 보이게') => ({
    pieceIndex: 1,
    positionKind: 'SECOND',
    position,
    text,
  });
  const disclosure = (
    draftId: string,
    confirmed: boolean,
    auth = authCreator,
  ) =>
    request(server)
      .put(`/drafts/${draftId}/ad-disclosure`)
      .set(auth)
      .send({ confirmed });
  const getVersion = (draftId: string, auth = authCreator) =>
    request(server).get(`/drafts/${draftId}`).set(auth);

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

  it('places a comment at a second of a video for both parties', async () => {
    const { id } = await guided();
    const v1 = await submit(id);
    const draftId = v1.made.draftId;
    const brand = (
      await comment(draftId, at(9, '끝 컷이 아쉬워요'), authBrand).expect(201)
    ).body as CommentBody;
    const creator = (await comment(draftId, at(3)).expect(201))
      .body as CommentBody;
    expect(brand).toMatchObject({
      pieceIndex: 1,
      positionKind: 'SECOND',
      position: 9,
      authorRole: 'COMMISSIONER',
      authorName: '느린결',
      mine: true,
      text: '끝 컷이 아쉬워요',
    });
    expect(creator).toMatchObject({
      authorRole: 'CREATOR',
      authorName: '하루 한 컵',
    });
    // 양쪽에게 같은 목록이 위치 순으로 보이고 mine만 다르다.
    const seenByCreator = (await getVersion(draftId).expect(200))
      .body as VersionBody;
    const seenByBrand = (await getVersion(draftId, authBrand).expect(200))
      .body as VersionBody;
    expect(seenByCreator.comments.map((c) => [c.position, c.mine])).toEqual([
      [3, true],
      [9, false],
    ]);
    expect(seenByBrand.comments.map((c) => [c.position, c.mine])).toEqual([
      [3, false],
      [9, true],
    ]);
    // 상대에게 위치가 든 알림이 간다. 쓴 사람의 글은 알림에 없다.
    const toCreator = push.sent.filter(
      (p) => p.userId === OTHER && p.body.includes('댓글'),
    );
    expect(toCreator.map((p) => p.body)).toEqual([
      '초안 0:09 구간에 댓글이 달렸어요.',
    ]);
    expect(toCreator[0].data).toMatchObject({
      targetKind: 'DRAFT_REVIEW',
      targetId: draftId,
      role: 'CREATOR',
    });
    expect(JSON.stringify(push.sent)).not.toContain('끝 컷이 아쉬워요');
    const toBrand = push.sent.filter(
      (p) => p.userId === USER_A && p.body.includes('댓글'),
    );
    expect(toBrand.map((p) => p.body)).toEqual([
      '초안 0:03 구간에 댓글이 달렸어요.',
    ]);
  });

  it('records the brand activity only when the brand comments or confirms', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    const activity = async () =>
      (
        await prisma.draftApproval.findUniqueOrThrow({
          where: { draftVersionId: made.draftId },
        })
      ).lastBrandActivityAt;
    await comment(made.draftId, at(1)).expect(201);
    await disclosure(made.draftId, true).expect(200);
    expect(await activity()).toBeNull();
    clock.advance(60_000);
    await comment(made.draftId, at(2), authBrand).expect(201);
    expect(await activity()).toEqual(new Date(NOON.getTime() + 60_000));
    clock.advance(60_000);
    await disclosure(made.draftId, true, authBrand).expect(200);
    expect(await activity()).toEqual(new Date(NOON.getTime() + 120_000));
  });

  it('rejects a 301 character comment or a second past the video end', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    expect(
      messageOf(
        await comment(made.draftId, at(1, 'a'.repeat(301))).expect(400),
      ),
    ).toBe('300자까지 남길 수 있어요.');
    await comment(made.draftId, at(1, 'a'.repeat(300))).expect(201);
    await comment(made.draftId, at(21)).expect(400);
    await comment(made.draftId, at(-1)).expect(400);
    await comment(made.draftId, { ...at(1), pieceIndex: 2 }).expect(400);
    await comment(made.draftId, { ...at(1), text: '   ' }).expect(400);
    await comment(made.draftId, { ...at(1), text: '' }).expect(400);
    await comment(made.draftId, {
      pieceIndex: 1,
      positionKind: 'BODY',
      text: '본문?',
    }).expect(400);
    await comment(made.draftId, { ...at(1), extra: 1 }).expect(400);
    expect(await prisma.draftComment.count()).toBe(1);
  });

  it('places card news comments on an image index and blog comments on the body', async () => {
    const cards = await guided({ format: 'CARD_NEWS', pieces: 1 });
    const cardDraft = await submit(
      cards.id,
      { pieces: [{ pieceIndex: 1, files: [PHOTO, PHOTO] }] },
      'image/jpeg',
      1_000_000,
    );
    const image = (n: number) => ({
      pieceIndex: 1,
      positionKind: 'IMAGE',
      position: n,
      text: '색이 달라요',
    });
    await comment(cardDraft.made.draftId, image(2), authBrand).expect(201);
    await comment(cardDraft.made.draftId, image(3), authBrand).expect(400);
    await comment(cardDraft.made.draftId, image(0), authBrand).expect(400);
    await comment(cardDraft.made.draftId, at(1), authBrand).expect(400);
    expect(
      push.sent.filter((p) => p.body.includes('댓글')).map((p) => p.body),
    ).toEqual(['초안 2번째 장에 댓글이 달렸어요.']);

    await truncateTestDb(prisma);
    push.sent.length = 0;
    const blog = await guided({ format: 'BLOG', pieces: 1 });
    const blogDraft = await submit(
      blog.id,
      { pieces: [{ pieceIndex: 1, bodyText: '본문입니다', files: [PHOTO] }] },
      'image/jpeg',
      1_000_000,
    );
    await comment(
      blogDraft.made.draftId,
      { pieceIndex: 1, positionKind: 'BODY', text: '첫 문단이 길어요' },
      authBrand,
    ).expect(201);
    await comment(blogDraft.made.draftId, image(1), authBrand).expect(201);
    await comment(blogDraft.made.draftId, {
      pieceIndex: 1,
      positionKind: 'BODY',
      position: 1,
      text: '위치가 있는 본문 댓글',
    }).expect(400);
    expect(
      push.sent.filter((p) => p.body.includes('댓글')).map((p) => p.body),
    ).toEqual([
      '초안 본문에 댓글이 달렸어요.',
      '초안 1번째 사진에 댓글이 달렸어요.',
    ]);
  });

  it('refuses comments on an older version', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const v1 = await submit(id);
    const v2 = await submit(id);
    const res = await comment(v1.made.draftId, at(1)).expect(409);
    expect(messageOf(res)).toBe('이전 판본에는 댓글을 남길 수 없어요.');
    await comment(v2.made.draftId, at(1)).expect(201);
    expect(
      await prisma.draftComment.count({
        where: { draftVersionId: v1.made.draftId },
      }),
    ).toBe(0);
  });

  it('refuses comments before the first version is submitted and after approval', async () => {
    const { id } = await guided();
    const made = (
      await request(server)
        .post(`/collaborations/${id}/drafts`)
        .set(authCreator)
        .send(REEL)
        .expect(201)
    ).body as UploadBody;
    // 올라가는 중인 판본은 당사자에게도 없는 판본이다.
    await comment(made.draftId, at(1)).expect(404);
    await comment(made.draftId, at(1), authBrand).expect(404);
    storage.markUploaded(made.uploads[0].path, 30_000_000, 'video/mp4');
    await request(server)
      .post(`/drafts/${made.draftId}/complete`)
      .set(authCreator)
      .expect(200);
    await comment(made.draftId, at(1)).expect(201);
    await prisma.collaboration.update({
      where: { id },
      data: { stage: 'APPROVED' },
    });
    const res = await comment(made.draftId, at(1)).expect(409);
    expect(messageOf(res)).toBe('게시가 승인된 뒤에는 댓글을 남길 수 없어요.');
  });

  it('answers 404 to a stranger and keeps the comment endpoints out of reach of non-parties', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    await comment(made.draftId, at(1), authStranger).expect(404);
    await comment('not-a-uuid', at(1)).expect(404);
    await disclosure(made.draftId, true, authStranger).expect(404);
    expect(await prisma.draftComment.count()).toBe(0);
    expect(
      (
        await prisma.draftApproval.findUniqueOrThrow({
          where: { draftVersionId: made.draftId },
        })
      ).creatorAdConfirmedAt,
    ).toBeNull();
  });

  it('keeps the comment when a push cannot be sent', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    push.fail = true;
    try {
      await comment(made.draftId, at(1)).expect(201);
    } finally {
      push.fail = false;
    }
    expect(await prisma.draftComment.count()).toBe(1);
  });

  it('sets and clears only my own ad disclosure and shows both sides', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    const first = (await disclosure(made.draftId, true).expect(200))
      .body as VersionBody;
    expect(first.approval).toMatchObject({
      creatorAdConfirmed: true,
      brandAdConfirmed: false,
      approvedAt: null,
    });
    const second = (await disclosure(made.draftId, true, authBrand).expect(200))
      .body as VersionBody;
    expect(second.approval).toMatchObject({
      creatorAdConfirmed: true,
      brandAdConfirmed: true,
    });
    const cleared = (await disclosure(made.draftId, false).expect(200))
      .body as VersionBody;
    expect(cleared.approval).toMatchObject({
      creatorAdConfirmed: false,
      brandAdConfirmed: true,
    });
    await request(server)
      .put(`/drafts/${made.draftId}/ad-disclosure`)
      .set(authCreator)
      .send({ confirmed: 'yes' })
      .expect(400);
  });

  it('does not carry ad confirmations from v1 over to v2', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const v1 = await submit(id);
    await disclosure(v1.made.draftId, true).expect(200);
    await disclosure(v1.made.draftId, true, authBrand).expect(200);
    const v2 = await submit(id);
    expect(v2.body.approval).toMatchObject({
      creatorAdConfirmed: false,
      brandAdConfirmed: false,
    });
    const rows = await prisma.draftApproval.findMany({
      include: { draftVersion: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(
      rows.map((r) => [
        r.draftVersion.version,
        !!r.creatorAdConfirmedAt,
        !!r.brandAdConfirmedAt,
      ]),
    ).toEqual([
      [1, true, true],
      [2, false, false],
    ]);
    // 이전 판본의 확인은 읽기만 된다.
    const res = await disclosure(v1.made.draftId, false).expect(409);
    expect(messageOf(res)).toBe('이전 판본의 광고 표시 확인은 바꿀 수 없어요.');
  });

  it('fills the review buttons for each party and for older versions', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const v1 = await submit(id);
    const flags = (b: VersionBody) => [
      b.canComment,
      b.canConfirmAd,
      b.canApprove,
    ];
    expect(flags(v1.body)).toEqual([true, true, false]);
    await disclosure(v1.made.draftId, true).expect(200);
    await disclosure(v1.made.draftId, true, authBrand).expect(200);
    const brandView = (await getVersion(v1.made.draftId, authBrand).expect(200))
      .body as VersionBody;
    const creatorView = (await getVersion(v1.made.draftId).expect(200))
      .body as VersionBody;
    expect(flags(brandView)).toEqual([true, true, true]);
    expect(flags(creatorView)).toEqual([true, true, false]);
    await submit(id);
    const old = (await getVersion(v1.made.draftId, authBrand).expect(200))
      .body as VersionBody;
    expect(flags(old)).toEqual([false, false, false]);
    expect(old.isLatest).toBe(false);
  });
});

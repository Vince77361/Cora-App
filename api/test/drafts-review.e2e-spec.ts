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
  collaborationId: string;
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

describe('draft review: comments, ad disclosure, approval and extra revisions', () => {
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
    // 알림으로 판본을 바로 열어도 협업 현황을 읽을 수 있게 양쪽 모두 협업 id가 실린다.
    expect(seenByCreator.collaborationId).toBe(id);
    expect(seenByBrand.collaborationId).toBe(id);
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

  // ---- 게시 승인과 수정 한 번 더 허용 ----
  const approve = (draftId: string, version: number, auth = authBrand) =>
    request(server)
      .post(`/drafts/${draftId}/approve`)
      .set(auth)
      .send({ version });
  const allowExtra = (id: string, auth = authBrand) =>
    request(server).post(`/collaborations/${id}/drafts/allow-extra`).set(auth);
  const confirmBoth = async (draftId: string) => {
    await disclosure(draftId, true).expect(200);
    await disclosure(draftId, true, authBrand).expect(200);
  };
  const stageOf = async (id: string) =>
    (await prisma.collaboration.findUniqueOrThrow({ where: { id } })).stage;

  it('refuses approval while only the brand confirmed the ad disclosure', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    await disclosure(made.draftId, true, authBrand).expect(200);
    const res = await approve(made.draftId, 1).expect(409);
    expect(messageOf(res)).toBe(
      '양쪽이 광고 표시를 확인해야 게시를 승인할 수 있어요.',
    );
    expect(await stageOf(id)).toBe('REVIEWING');
    expect(
      (
        await prisma.draftApproval.findUniqueOrThrow({
          where: { draftVersionId: made.draftId },
        })
      ).approvedAt,
    ).toBeNull();
  });

  it('approves when both confirmed and moves to APPROVED', async () => {
    const { id } = await guided();
    const { made, body } = await submit(id);
    await confirmBoth(made.draftId);
    push.sent.length = 0;
    const res = await approve(made.draftId, 1).expect(200);
    const model = res.body as VersionBody;
    expect(model.approval).toMatchObject({
      creatorAdConfirmed: true,
      brandAdConfirmed: true,
      approvedAt: NOON.toISOString(),
    });
    expect(model).toMatchObject({
      canComment: false,
      canConfirmAd: false,
      canApprove: false,
    });
    expect(await stageOf(id)).toBe('APPROVED');
    // 크리에이터에게 푸시, 반응 알림 작업은 취소.
    const sent = push.sent.filter((p) => p.userId === OTHER);
    expect(sent.map((p) => p.body)).toEqual([
      '판본 v1의 게시가 승인됐어요. 게시하고 링크를 제출해 주세요.',
    ]);
    expect(sent[0].data).toMatchObject({
      targetKind: 'DRAFT_REVIEW',
      targetId: made.draftId,
      role: 'CREATOR',
    });
    expect(scheduler.pending().map((j) => j.jobKey)).not.toContain(
      `draft-react:${made.draftId}`,
    );
    // 두 번 눌러도 한 번만 승인된다.
    await approve(made.draftId, 1).expect(409);
    expect(body.version).toBe(1);
  });

  it('records the file codes of the approved version', async () => {
    const { id } = await guided({ format: 'CARD_NEWS', pieces: 2 });
    const { made, body } = await submit(
      id,
      {
        pieces: [
          { pieceIndex: 1, files: [PHOTO] },
          { pieceIndex: 2, files: [PHOTO, PHOTO] },
        ],
      },
      'image/jpeg',
      1_000_000,
    );
    await confirmBoth(made.draftId);
    const res = (await approve(made.draftId, 1).expect(200))
      .body as VersionBody;
    expect(res.approval.approvedFileCodes).toEqual(
      body.pieces.map((p) => p.fileCode),
    );
    const row = await prisma.draftApproval.findUniqueOrThrow({
      where: { draftVersionId: made.draftId },
    });
    expect(row.approvedFileCodes).toEqual(body.pieces.map((p) => p.fileCode));
    expect(row.approvedFileCodes).toHaveLength(2);
  });

  it('refuses approval of an older version with STALE_VERSION and names the latest', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const v1 = await submit(id);
    // v1을 보고 양쪽이 확인한 뒤 크리에이터가 v2를 올렸다. v1을 보고 있던 브랜드의 승인은 막힌다.
    await confirmBoth(v1.made.draftId);
    const v2 = await submit(id);
    const res = await approve(v1.made.draftId, 1).expect(409);
    expect(res.body).toMatchObject({
      error: {
        code: 'STALE_VERSION',
        message: '이전 판본이라 승인할 수 없어요',
        details: { latestVersion: 2, latestDraftId: v2.made.draftId },
      },
    });
    expect(await stageOf(id)).toBe('REVIEWING');
  });

  it('rejects an approval whose version number does not match the draft', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    await confirmBoth(made.draftId);
    await approve(made.draftId, 2).expect(400);
    await request(server)
      .post(`/drafts/${made.draftId}/approve`)
      .set(authBrand)
      .send({})
      .expect(400);
    expect(await stageOf(id)).toBe('REVIEWING');
  });

  it('lets only one of approve and a new version submission win', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    const v1 = await submit(id);
    await confirmBoth(v1.made.draftId);
    const made = (
      await request(server)
        .post(`/collaborations/${id}/drafts`)
        .set(authCreator)
        .send(REEL)
        .expect(201)
    ).body as UploadBody;
    storage.markUploaded(made.uploads[0].path, 30_000_000, 'video/mp4');
    const [approved, completed] = await Promise.all([
      approve(v1.made.draftId, 1),
      request(server).post(`/drafts/${made.draftId}/complete`).set(authCreator),
    ]);
    const statuses = [approved.status, completed.status].sort();
    // 승인이 먼저면 제출이 409, 제출이 먼저면 승인이 STALE_VERSION 409: 둘 다 성공하는 일은 없다.
    expect(statuses).toEqual([200, 409]);
    const stage = await stageOf(id);
    const submitted = await prisma.draftVersion.count({
      where: { collaborationId: id, status: 'SUBMITTED' },
    });
    if (approved.status === 200) {
      expect(stage).toBe('APPROVED');
      expect(submitted).toBe(1);
    } else {
      expect(stage).toBe('REVIEWING');
      expect(submitted).toBe(2);
      expect((approved.body as { error: { code: string } }).error.code).toBe(
        'STALE_VERSION',
      );
    }
  });

  it('rejects a comment with a NUL or other control character with 400 and stores nothing', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    for (const text of ['끝\u0000 컷', '\u0007벨', '지움\u007f']) {
      const res = await comment(made.draftId, at(1, text)).expect(400);
      expect(messageOf(res)).toBe('댓글에 쓸 수 없는 글자가 들어 있어요.');
    }
    expect(await prisma.draftComment.count()).toBe(0);
    // 줄바꿈과 탭은 그대로 저장된다.
    await comment(made.draftId, at(1, '첫 줄\n둘째\t줄')).expect(201);
    expect(await prisma.draftComment.count()).toBe(1);
  });

  it('lets a comment and the approval race without a comment landing after the approval', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    await confirmBoth(made.draftId);
    const [commented, approved] = await Promise.all([
      comment(made.draftId, at(2, '마지막 한마디'), authBrand),
      approve(made.draftId, 1),
    ]);
    // 승인은 어느 쪽이 먼저여도 성공한다. 댓글은 승인보다 먼저면 남고, 늦으면 409로 거절된다.
    expect(approved.status).toBe(200);
    expect([201, 409]).toContain(commented.status);
    expect(await prisma.draftComment.count()).toBe(
      commented.status === 201 ? 1 : 0,
    );
    if (commented.status === 409) {
      expect(messageOf(commented)).toBe(
        '게시가 승인된 뒤에는 댓글을 남길 수 없어요.',
      );
    }
    expect(await stageOf(id)).toBe('APPROVED');
    // 승인이 끝난 뒤에는 어느 쪽도 댓글을 더 달 수 없다.
    await comment(made.draftId, at(3), authBrand).expect(409);
  });

  it('never leaves an approval whose ad confirmation was switched off at the same time', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    await confirmBoth(made.draftId);
    const [switchedOff, approved] = await Promise.all([
      disclosure(made.draftId, false),
      approve(made.draftId, 1),
    ]);
    const row = await prisma.draftApproval.findUniqueOrThrow({
      where: { draftVersionId: made.draftId },
    });
    if (approved.status === 200) {
      // 승인이 먼저: 해제는 거절되고 확인 시각은 그대로 남는다.
      expect(switchedOff.status).toBe(409);
      expect(messageOf(switchedOff)).toBe(
        '게시가 승인된 뒤에는 광고 표시 확인을 바꿀 수 없어요.',
      );
      expect(row.approvedAt).not.toBeNull();
      expect(row.creatorAdConfirmedAt).not.toBeNull();
      expect(await stageOf(id)).toBe('APPROVED');
    } else {
      // 해제가 먼저: 양쪽 확인이 아니라서 승인이 거절된다.
      expect(approved.status).toBe(409);
      expect(switchedOff.status).toBe(200);
      expect(messageOf(approved)).toBe(
        '양쪽이 광고 표시를 확인해야 게시를 승인할 수 있어요.',
      );
      expect(row.approvedAt).toBeNull();
      expect(row.creatorAdConfirmedAt).toBeNull();
      expect(await stageOf(id)).toBe('REVIEWING');
    }
  });

  it('refuses approval and allow-extra from the creator', async () => {
    const { id } = await guided({ revisionScope: 'GUIDE_1' });
    const { made } = await submit(id);
    await confirmBoth(made.draftId);
    await approve(made.draftId, 1, authCreator).expect(403);
    await allowExtra(id, authCreator).expect(403);
    await approve(made.draftId, 1, authStranger).expect(404);
    await allowExtra(id, authStranger).expect(404);
    expect(await stageOf(id)).toBe('REVIEWING');
    expect(
      (await prisma.collaboration.findUniqueOrThrow({ where: { id } }))
        .extraRevisionsAllowed,
    ).toBe(0);
  });

  it('allows one more version after the brand allows an extra revision', async () => {
    const { id } = await guided({ revisionScope: 'GUIDE_1' });
    await submit(id);
    push.sent.length = 0;
    const res = (await allowExtra(id).expect(200)).body as {
      maxVersions: number;
      exhausted: boolean;
      canUpload: boolean;
      canAllowExtra: boolean;
    };
    expect(res).toMatchObject({
      maxVersions: 2,
      exhausted: false,
      canUpload: false,
      canAllowExtra: false,
    });
    const sent = push.sent.filter((p) => p.userId === OTHER);
    expect(sent.map((p) => p.body)).toEqual([
      '느린결이 수정을 한 번 더 허용했어요. 초안을 다시 올릴 수 있어요.',
    ]);
    const v2 = await submit(id);
    expect(v2.body.version).toBe(2);
    // 한 번 더 쓰고 나면 다시 막힌다.
    await request(server)
      .post(`/collaborations/${id}/drafts`)
      .set(authCreator)
      .send(REEL)
      .expect(409);
  });

  it('refuses allow-extra before the allowance is used up and twice at once', async () => {
    const { id } = await guided({ revisionScope: 'DRAFT_1' });
    await submit(id);
    const early = await allowExtra(id).expect(409);
    expect(messageOf(early)).toBe('아직 올릴 수 있는 횟수가 남아 있어요.');
    await submit(id);
    const results = await Promise.all([allowExtra(id), allowExtra(id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      (await prisma.collaboration.findUniqueOrThrow({ where: { id } }))
        .extraRevisionsAllowed,
    ).toBe(1);
  });

  it('refuses allow-extra outside REVIEWING', async () => {
    const { id } = await guided({ revisionScope: 'GUIDE_1' });
    await allowExtra(id).expect(409);
    expect(
      (await prisma.collaboration.findUniqueOrThrow({ where: { id } }))
        .extraRevisionsAllowed,
    ).toBe(0);
  });

  it('accepts the link submission only after approval', async () => {
    const { id } = await guided();
    const { made } = await submit(id);
    const link = { url: 'https://www.instagram.com/reel/Cx1abCdEfG2/' };
    await request(server)
      .post(`/collaborations/${id}/submission`)
      .set(authCreator)
      .send(link)
      .expect(409);
    await confirmBoth(made.draftId);
    await approve(made.draftId, 1).expect(200);
    await request(server)
      .post(`/collaborations/${id}/submission`)
      .set(authCreator)
      .send(link)
      .expect(200);
    expect(await stageOf(id)).toBe('PUBLISHED');
  });

  it('records the brand activity on an extra revision allowance', async () => {
    const { id } = await guided({ revisionScope: 'GUIDE_1' });
    const { made } = await submit(id);
    await allowExtra(id).expect(200);
    const row = await prisma.draftApproval.findUniqueOrThrow({
      where: { draftVersionId: made.draftId },
    });
    expect(row.lastBrandActivityAt).toEqual(NOON);
  });
});

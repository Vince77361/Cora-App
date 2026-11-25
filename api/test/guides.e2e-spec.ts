import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { CollaborationsRepository } from '../src/collaborations/collaborations.repository';
import { Clock } from '../src/common/clock';
import { ContentDraftPort } from '../src/integrations/content-draft/content-draft.port';
import { PushPort } from '../src/integrations/push/push.port';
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
import { FakePushPort } from './support/fake-push.port';
import { USER_A } from './support/fake-token-verifier';

jest.setTimeout(60000);

const NOON = new Date('2026-11-11T03:00:00.000Z');
const SCENES = ['세안', '옷 고르기', '주얼리 착용'];
const NOT_EDITABLE = '기획 방향을 더 고칠 수 없어요.';

interface GuideBody {
  collaborationId: string;
  termsVersion: number;
  title: string;
  myRole: string;
  brandDecides: string[];
  creatorDecides: string[];
  scenes: string[];
  draftSavedAt: string | null;
  sharedAt: string | null;
  hasUnsharedChanges: boolean;
  revisionRequested: boolean;
  canEdit: boolean;
  canRequestRevision: boolean;
}

describe('production guide', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let push: FakePushPort;
  let drafts: ContentDraftPort;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const guideOf = (res: request.Response) => res.body as GuideBody;
  const read = (id: string, auth = authCreator) =>
    request(server).get(`/collaborations/${id}/guide`).set(auth);
  const save = (id: string, scenes: unknown, auth = authCreator) =>
    request(server)
      .put(`/collaborations/${id}/guide`)
      .set(auth)
      .send({ scenes });
  const requestReview = (id: string, scenes: unknown, auth = authCreator) =>
    request(server)
      .post(`/collaborations/${id}/guide/review-request`)
      .set(auth)
      .send({ scenes });
  const requestRevision = (id: string, auth = authBrand) =>
    request(server)
      .post(`/collaborations/${id}/guide/revision-request`)
      .set(auth);
  // 계약까지 만드는 동안 간 알림(서로 관심, 조건 확인, 계약 체결 등)은 이 시험의 대상이 아니라서 비운다.
  const contracted = async (opts: ContractedOptions = {}) => {
    const made = await createContractedBrandCollaboration(app, prisma, opts);
    push.sent.length = 0;
    await prisma.notification.deleteMany();
    return made;
  };
  const stageOf = async (id: string) =>
    (await prisma.collaboration.findUniqueOrThrow({ where: { id } })).stage;

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    push = app.get<FakePushPort>(PushPort);
    drafts = app.get(ContentDraftPort);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
    push.sent.length = 0;
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('generates three scenes and both columns on the creator first read', async () => {
    const { id } = await contracted();
    const res = await read(id).expect(200);
    expect(guideOf(res)).toMatchObject({
      collaborationId: id,
      myRole: 'CREATOR',
      scenes: SCENES,
      brandDecides: [
        '제품 로고가 보이게',
        '광고 관계 표시',
        '확인 안 된 효능 표현 빼기',
      ],
      creatorDecides: [
        '도입부와 이야기 흐름',
        '촬영 장소·구도·음악',
        '평소 말투와 솔직한 후기',
      ],
      draftSavedAt: null,
      sharedAt: null,
      revisionRequested: false,
      canEdit: true,
      canRequestRevision: false,
    });
    const rows = await prisma.productionGuide.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      collaborationId: id,
      scenes: SCENES,
      sharedScenes: [],
      shareCount: 0,
    });
    // 두 번째 읽기는 같은 행을 그대로 돌려주고 장면을 다시 만들지 않는다.
    const spy = jest.spyOn(drafts, 'generateGuideScenes');
    await read(id).expect(200);
    expect(spy).not.toHaveBeenCalled();
    expect(await prisma.productionGuide.count()).toBe(1);
  });

  it('shows the brand an unshared guide without generating scenes', async () => {
    const { id } = await contracted();
    const spy = jest.spyOn(drafts, 'generateGuideScenes');
    const res = await read(id, authBrand).expect(200);
    expect(guideOf(res)).toMatchObject({
      myRole: 'COMMISSIONER',
      scenes: [],
      sharedAt: null,
      draftSavedAt: null,
      hasUnsharedChanges: false,
      canEdit: false,
      canRequestRevision: false,
    });
    expect(guideOf(res).brandDecides).toContain('광고 관계 표시');
    expect(spy).not.toHaveBeenCalled();
    // 브랜드가 읽어도 행을 만들지 않는다.
    expect(await prisma.productionGuide.count()).toBe(0);
  });

  it('falls back to three plain scenes when generation fails', async () => {
    const { id } = await contracted({ title: 'fail 손목 루틴' });
    const res = await read(id).expect(200);
    expect(guideOf(res).scenes).toEqual(['도입', '제품 사용', '마무리']);
  });

  it('returns the contracted terms version with the guide', async () => {
    const { id } = await contracted({
      title: '출근 전 30초, 오늘의 손목 루틴',
    });
    for (const auth of [authCreator, authBrand]) {
      const res = await read(id, auth).expect(200);
      expect(guideOf(res)).toMatchObject({
        termsVersion: 2,
        title: '출근 전 30초, 오늘의 손목 루틴',
      });
    }
    expect((await prisma.productionGuide.findFirstOrThrow()).termsVersion).toBe(
      2,
    );
  });

  it('refuses the guide before the contract is concluded', async () => {
    const { id } = await contracted();
    await prisma.collaboration.update({
      where: { id },
      data: { stage: 'AGREED' },
    });
    for (const auth of [authCreator, authBrand]) {
      expect(codeOf(await read(id, auth).expect(409))).toBe('CONFLICT');
    }
  });

  it('keeps a dropped collaboration readable after the contract and refuses every write', async () => {
    const { id } = await contracted();
    await prisma.collaboration.update({
      where: { id },
      data: { stage: 'DROPPED', dropReason: 'SCHEDULE', droppedById: USER_A },
    });
    for (const auth of [authCreator, authBrand]) {
      expect(guideOf(await read(id, auth).expect(200)).canEdit).toBe(false);
    }
    // 그만둔 협업을 열었다고 장면을 만들거나 행을 남기지 않는다.
    expect(await prisma.productionGuide.count()).toBe(0);
    for (const res of [
      await save(id, ['세안']).expect(409),
      await requestReview(id, ['세안']).expect(409),
    ]) {
      expect(messageOf(res)).toBe(NOT_EDITABLE);
    }
  });

  it('keeps the stage and sends nothing on a private draft save', async () => {
    const { id } = await contracted();
    clock.set(new Date(NOON.getTime() + 60_000));
    const res = await save(id, ['  나만의 장면  ', '둘째']).expect(200);
    expect(guideOf(res)).toMatchObject({
      scenes: ['나만의 장면', '둘째'],
      draftSavedAt: '2026-11-11T03:01:00.000Z',
      sharedAt: null,
      canEdit: true,
    });
    expect(await stageOf(id)).toBe('CONTRACTED');
    expect(push.sent).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(0);
    const row = await prisma.productionGuide.findFirstOrThrow();
    expect(row).toMatchObject({
      sharedScenes: [],
      shareCount: 0,
      sharedAt: null,
    });
  });

  it('saves a private draft any number of times before the review request', async () => {
    const { id } = await contracted();
    for (let i = 1; i <= 7; i += 1) {
      const res = await save(id, [`장면 ${i}`]).expect(200);
      expect(guideOf(res).scenes).toEqual([`장면 ${i}`]);
    }
    expect(await stageOf(id)).toBe('CONTRACTED');
    expect((await prisma.productionGuide.findFirstOrThrow()).shareCount).toBe(
      0,
    );
    // 마지막 값이 다시 읽을 때 보인다.
    expect(guideOf(await read(id).expect(200)).scenes).toEqual(['장면 7']);
  });

  it('never shows the private draft to the brand', async () => {
    const { id } = await contracted();
    await save(id, ['아주 비밀스러운 장면']).expect(200);
    const res = await read(id, authBrand).expect(200);
    expect(guideOf(res)).toMatchObject({
      scenes: [],
      draftSavedAt: null,
      sharedAt: null,
      hasUnsharedChanges: false,
    });
    expect(JSON.stringify(res.body)).not.toContain('비밀스러운');
    // 검토 요청 뒤 고친 작업본도 브랜드에게는 보이지 않는다(방향 수정 요청이 와야 고칠 수 있으니 DB로 흉내 낸다).
    await requestReview(id, ['공유한 장면']).expect(200);
    await prisma.productionGuide.update({
      where: { collaborationId: id },
      data: { scenes: ['다시 고치는 중'], draftSavedAt: clock.now() },
    });
    const after = await read(id, authBrand).expect(200);
    expect(guideOf(after)).toMatchObject({
      scenes: ['공유한 장면'],
      draftSavedAt: null,
      hasUnsharedChanges: false,
    });
    expect(JSON.stringify(after.body)).not.toContain('다시 고치는 중');
  });

  it('moves CONTRACTED to GUIDED on the first review request and notifies the brand', async () => {
    const { id } = await contracted();
    clock.set(new Date(NOON.getTime() + 120_000));
    const res = await requestReview(id, ['세안', ' 옷 고르기 ']).expect(200);
    expect(guideOf(res)).toMatchObject({
      scenes: ['세안', '옷 고르기'],
      sharedAt: '2026-11-11T03:02:00.000Z',
      hasUnsharedChanges: false,
      canEdit: false,
    });
    expect(await stageOf(id)).toBe('GUIDED');
    const row = await prisma.productionGuide.findFirstOrThrow();
    expect(row).toMatchObject({
      scenes: ['세안', '옷 고르기'],
      sharedScenes: ['세안', '옷 고르기'],
      shareCount: 1,
      revisionRequestedAt: null,
    });

    const sent = push.sent.filter((p) => p.userId === USER_A);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe('하루 한 컵님이 기획 방향 검토를 요청했어요.');
    expect(sent[0].data).toMatchObject({
      targetKind: 'GUIDE',
      targetId: id,
      role: 'BRAND',
    });
    const inbox = await prisma.notification.findMany({
      where: { userId: USER_A },
    });
    expect(inbox).toMatchObject([
      { kind: 'GUIDE_REVIEW_REQUESTED', tab: 'COLLABORATION' },
    ]);

    const brandView = await read(id, authBrand).expect(200);
    expect(guideOf(brandView)).toMatchObject({
      scenes: ['세안', '옷 고르기'],
      sharedAt: '2026-11-11T03:02:00.000Z',
      draftSavedAt: null,
    });
  });

  it('rejects a scene name with a NUL or other control character with 400 on both writes and stores nothing', async () => {
    const { id } = await contracted();
    for (const name of ['세안\u0000', '\u0007벨', '옷\u007f']) {
      for (const send of [save, requestReview]) {
        const res = await send(id, ['정상', name]).expect(400);
        expect(codeOf(res)).toBe('VALIDATION_FAILED');
        expect(JSON.stringify(res.body)).toContain(
          '장면 이름에 쓸 수 없는 글자가 들어 있어요.',
        );
      }
    }
    expect(await prisma.productionGuide.count()).toBe(0);
  });

  it('rejects six scenes or a 21 character scene', async () => {
    const { id } = await contracted();
    const bad: unknown[] = [
      ['1', '2', '3', '4', '5', '6'],
      ['가'.repeat(21)],
      [],
      ['   '],
      [''],
      [1, 2],
      'scene',
    ];
    for (const scenes of bad) {
      expect(codeOf(await save(id, scenes).expect(400))).toBe(
        'VALIDATION_FAILED',
      );
      expect(codeOf(await requestReview(id, scenes).expect(400))).toBe(
        'VALIDATION_FAILED',
      );
    }
    // 모르는 필드는 400이다(작업본·사본을 몰래 바꾸는 길이 없다).
    for (const extra of [
      { scenes: ['세안'], sharedScenes: ['몰래 바꾼 사본'] },
      { scenes: ['세안'], shareCount: 0 },
    ]) {
      expect(
        codeOf(
          await request(server)
            .put(`/collaborations/${id}/guide`)
            .set(authCreator)
            .send(extra)
            .expect(400),
        ),
      ).toBe('VALIDATION_FAILED');
      expect(
        codeOf(
          await request(server)
            .post(`/collaborations/${id}/guide/review-request`)
            .set(authCreator)
            .send(extra)
            .expect(400),
        ),
      ).toBe('VALIDATION_FAILED');
    }
    // 5개와 20자는 된다(경계).
    await save(id, ['가'.repeat(20), '2', '3', '4', '5']).expect(200);
    expect(await stageOf(id)).toBe('CONTRACTED');
  });

  it('refuses a private save or a second review request without a revision request', async () => {
    const { id } = await contracted();
    await requestReview(id, ['세안']).expect(200);
    for (const res of [
      await save(id, ['바꾼 장면']).expect(409),
      await requestReview(id, ['바꾼 장면']).expect(409),
    ]) {
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe(NOT_EDITABLE);
    }
    const row = await prisma.productionGuide.findFirstOrThrow();
    expect(row).toMatchObject({ scenes: ['세안'], shareCount: 1 });
    expect(push.sent.filter((p) => p.userId === USER_A)).toHaveLength(1);
  });

  it('lets a GUIDE_1 brand request one revision and the creator request review once more', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    await requestReview(id, ['세안', '옷 고르기']).expect(200);
    push.sent.length = 0;

    const brandBefore = await read(id, authBrand).expect(200);
    expect(guideOf(brandBefore)).toMatchObject({
      canRequestRevision: true,
      revisionRequested: false,
    });
    const revised = await requestRevision(id).expect(200);
    expect(guideOf(revised)).toMatchObject({
      revisionRequested: true,
      canRequestRevision: false,
      canEdit: false,
      scenes: ['세안', '옷 고르기'],
    });
    const toCreator = push.sent.filter((p) => p.userId !== USER_A);
    expect(toCreator).toHaveLength(1);
    expect(toCreator[0].body).toBe(
      '느린결이 기획 방향 수정을 요청했어요. 대화에서 의견을 확인해 주세요.',
    );
    expect(toCreator[0].data).toMatchObject({
      targetKind: 'GUIDE',
      targetId: id,
      role: 'CREATOR',
    });
    expect(await stageOf(id)).toBe('GUIDED');
    // 같은 요청을 다시 하면 막힌다.
    expect(codeOf(await requestRevision(id).expect(409))).toBe('CONFLICT');

    const creatorView = await read(id).expect(200);
    expect(guideOf(creatorView)).toMatchObject({
      canEdit: true,
      revisionRequested: true,
    });
    await save(id, ['세안', '옷 고르기', '주얼리 착용']).expect(200);
    push.sent.length = 0;
    const again = await requestReview(id, ['세안', '주얼리 착용']).expect(200);
    expect(guideOf(again)).toMatchObject({
      scenes: ['세안', '주얼리 착용'],
      canEdit: false,
      revisionRequested: true,
      canRequestRevision: false,
    });
    expect(await stageOf(id)).toBe('GUIDED');
    const row = await prisma.productionGuide.findFirstOrThrow();
    expect(row.shareCount).toBe(2);
    expect(row.revisionRequestedAt).not.toBeNull();
    expect(push.sent.filter((p) => p.userId === USER_A)).toHaveLength(1);
    // 세 번째 검토 요청과 두 번째 방향 수정 요청은 없다.
    expect(codeOf(await requestReview(id, ['또']).expect(409))).toBe(
      'CONFLICT',
    );
    expect(codeOf(await requestRevision(id).expect(409))).toBe('CONFLICT');
  });

  it('keeps showing the brand the last shared scenes while the creator edits after a revision request', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    await requestReview(id, ['지난번 장면']).expect(200);
    await requestRevision(id).expect(200);
    const saved = await save(id, ['새로 고치는 장면']).expect(200);
    expect(guideOf(saved)).toMatchObject({
      scenes: ['새로 고치는 장면'],
      hasUnsharedChanges: true,
    });
    const brandView = await read(id, authBrand).expect(200);
    expect(guideOf(brandView)).toMatchObject({
      scenes: ['지난번 장면'],
      draftSavedAt: null,
      hasUnsharedChanges: false,
      revisionRequested: true,
    });
    expect(JSON.stringify(brandView.body)).not.toContain('새로 고치는');
  });

  it('refuses a revision request for DRAFT_1 terms or after a draft exists', async () => {
    const draftTerms = await contracted({ revisionScope: 'DRAFT_1' });
    await requestReview(draftTerms.id, ['세안']).expect(200);
    const view = await read(draftTerms.id, authBrand).expect(200);
    expect(guideOf(view).canRequestRevision).toBe(false);
    expect(codeOf(await requestRevision(draftTerms.id).expect(409))).toBe(
      'CONFLICT',
    );
  });

  it('refuses a revision request after a draft was submitted', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    await requestReview(id, ['세안']).expect(200);
    await prisma.draftVersion.create({
      data: {
        collaborationId: id,
        version: 1,
        status: 'SUBMITTED',
        submittedAt: clock.now(),
      },
    });
    expect(codeOf(await requestRevision(id).expect(409))).toBe('CONFLICT');
    expect(
      guideOf(await read(id, authBrand).expect(200)).canRequestRevision,
    ).toBe(false);
  });

  it('refuses a revision request before the review is requested', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    expect(codeOf(await requestRevision(id).expect(409))).toBe('CONFLICT');
  });

  it('keeps each role to its own actions', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    expect(codeOf(await save(id, ['세안'], authBrand).expect(403))).toBe(
      'FORBIDDEN',
    );
    expect(
      codeOf(await requestReview(id, ['세안'], authBrand).expect(403)),
    ).toBe('FORBIDDEN');
    expect(codeOf(await requestRevision(id, authCreator).expect(403))).toBe(
      'FORBIDDEN',
    );
    expect(await prisma.productionGuide.count()).toBe(0);
  });

  it('returns 404 for a store collaboration or a non-party', async () => {
    const { id } = await contracted();
    for (const call of [
      () => read(id, authStranger),
      () => save(id, ['세안'], authStranger),
      () => requestReview(id, ['세안'], authStranger),
      () => requestRevision(id, authStranger),
      () => read('not-a-uuid'),
      () => read('00000000-0000-4000-8000-000000000000'),
    ]) {
      expect(codeOf(await call().expect(404))).toBe('NOT_FOUND');
    }
    await prisma.collaboration.update({
      where: { id },
      data: { kind: 'STORE_OFFER' },
    });
    for (const call of [
      () => read(id),
      () => read(id, authBrand),
      () => save(id, ['세안']),
      () => requestReview(id, ['세안']),
      () => requestRevision(id, authBrand),
    ]) {
      expect(codeOf(await call().expect(404))).toBe('NOT_FOUND');
    }
    expect(await prisma.productionGuide.count()).toBe(0);
  });

  it('requires a login', async () => {
    const { id } = await contracted();
    await request(server).get(`/collaborations/${id}/guide`).expect(401);
  });

  it('lets only one of two concurrent first review requests advance the stage', async () => {
    const { id } = await contracted();
    await read(id).expect(200);
    const results = await Promise.all([
      requestReview(id, ['세안', '옷 고르기']),
      requestReview(id, ['세안', '옷 고르기']),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stageOf(id)).toBe('GUIDED');
    expect((await prisma.productionGuide.findFirstOrThrow()).shareCount).toBe(
      1,
    );
    expect(push.sent.filter((p) => p.userId === USER_A)).toHaveLength(1);
  });

  it('lets only one of two concurrent first review requests win even before the row exists', async () => {
    const { id } = await contracted();
    const results = await Promise.all([
      requestReview(id, ['세안']),
      requestReview(id, ['옷']),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.productionGuide.count()).toBe(1);
    expect(await stageOf(id)).toBe('GUIDED');
  });

  it('lets only one of two concurrent revision requests succeed', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    await requestReview(id, ['세안']).expect(200);
    push.sent.length = 0;
    const results = await Promise.all([
      requestRevision(id),
      requestRevision(id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(push.sent.filter((p) => p.userId !== USER_A)).toHaveLength(1);
  });

  // 읽은 뒤 다른 전이(멈춤)가 끼어든 경합을 흉내 낸다: advance가 불리기 직전에 단계를 바꾼다.
  const haltBeforeAdvance = (id: string, to: 'HALTED') => {
    const repository = app.get(CollaborationsRepository);
    const original = repository.advance.bind(repository);
    return jest
      .spyOn(repository, 'advance')
      .mockImplementationOnce(async (...args) => {
        await prisma.collaboration.update({
          where: { id },
          data: { stage: to },
        });
        return original(...args);
      });
  };

  it('rolls the first review request back when the stage changes under it', async () => {
    const { id } = await contracted();
    await read(id).expect(200);
    haltBeforeAdvance(id, 'HALTED');
    const res = await requestReview(id, ['세안']).expect(409);
    expect(messageOf(res)).toBe(NOT_EDITABLE);
    // 사본과 횟수가 함께 되돌아간다(반쯤 검토 요청된 상태가 남지 않는다).
    expect(await prisma.productionGuide.findFirstOrThrow()).toMatchObject({
      shareCount: 0,
      sharedAt: null,
      sharedScenes: [],
    });
    expect(await stageOf(id)).toBe('HALTED');
    expect(push.sent.filter((p) => p.userId === USER_A)).toHaveLength(0);
  });

  it('rolls the revision request back when the stage changes under it', async () => {
    const { id } = await contracted({ revisionScope: 'GUIDE_1' });
    await requestReview(id, ['세안']).expect(200);
    push.sent.length = 0;
    haltBeforeAdvance(id, 'HALTED');
    await requestRevision(id).expect(409);
    expect(
      (await prisma.productionGuide.findFirstOrThrow()).revisionRequestedAt,
    ).toBeNull();
    expect(push.sent).toHaveLength(0);
  });

  it('does not fail the request when the push cannot be sent', async () => {
    const { id } = await contracted();
    push.fail = true;
    try {
      await requestReview(id, ['세안']).expect(200);
    } finally {
      push.fail = false;
    }
    expect(await stageOf(id)).toBe('GUIDED');
  });
});

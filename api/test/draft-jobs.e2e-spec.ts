import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/common/clock';
import { PushPort } from '../src/integrations/push/push.port';
import { StoragePort } from '../src/integrations/storage/storage.port';
import { JobScheduler } from '../src/jobs/job-scheduler';
import { OpsRunner } from '../src/ops/ops.runner';
import { createTestApp, httpOf } from './helpers/create-test-app';
import {
  authBrand,
  authCreator,
  ContractedOptions,
  createContractedBrandCollaboration,
} from './helpers/contracted-collaboration';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakePushPort } from './support/fake-push.port';
import { FakeStoragePort } from './support/fake-storage.port';
import { OTHER, USER_A } from './support/fake-token-verifier';

jest.setTimeout(60000);

const DAY = 24 * 60 * 60 * 1000;
// 한국 시간 11-11 12:00. 캠페인의 제작 시작일은 11-20이다(contracted-collaboration 도우미).
const NOON = new Date('2026-11-11T03:00:00.000Z');
// 제작 시작일 + 14일(12-04)의 10:00 KST.
const DUE_AT = new Date('2026-12-04T01:00:00.000Z');
const SCENES = ['세안', '옷 고르기', '주얼리 착용'];
const VIDEO = { contentType: 'video/mp4', sizeBytes: 30_000_000 };
const REEL = { pieces: [{ pieceIndex: 1, durationSec: 20, files: [VIDEO] }] };
const WHO = ['--operator', '김운영', '--reason', '운영 확인 후 처리'];
const DUE_TEXT = '제작 시작일에서 14일이 지났어요. 초안을 올려 주세요.';

describe('draft deadline reminders and file cleanup', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let storage: FakeStoragePort;
  let push: FakePushPort;
  let scheduler: FakeJobScheduler;

  const ops = (...args: string[]) => app.get(OpsRunner).run([...args, ...WHO]);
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
  const submit = async (id: string) => {
    const made = (
      await request(server)
        .post(`/collaborations/${id}/drafts`)
        .set(authCreator)
        .send(REEL)
        .expect(201)
    ).body as { draftId: string; uploads: { path: string }[] };
    for (const u of made.uploads) {
      storage.markUploaded(u.path, 30_000_000, 'video/mp4');
    }
    await request(server)
      .post(`/drafts/${made.draftId}/complete`)
      .set(authCreator)
      .expect(200);
    return made;
  };
  const stageOf = async (id: string) =>
    (await prisma.collaboration.findUniqueOrThrow({ where: { id } })).stage;
  const pushesTo = (userId: string, body?: string) =>
    push.sent.filter(
      (p) => p.userId === userId && (body === undefined || p.body === body),
    );
  const jobsOf = (key: string) =>
    scheduler.jobs.filter((j) => j.jobKey === key);
  const comment = (draftId: string, auth = authBrand) =>
    request(server).post(`/drafts/${draftId}/comments`).set(auth).send({
      pieceIndex: 1,
      positionKind: 'SECOND',
      position: 3,
      text: '로고가 잘 보이게',
    });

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

  describe('creator reminder 14 days after the start date', () => {
    it('registers the reminder at 10:00 Korea time 14 days after the agreed start date when the contract is concluded', async () => {
      const { id } = await contracted();
      expect(jobsOf(`draft-due:${id}`)).toEqual([
        expect.objectContaining({
          name: 'draft-due-reminder',
          payload: { collaborationId: id },
          runAt: DUE_AT,
          status: 'pending',
        }),
      ]);
    });

    it('reminds the creator once when no draft exists and never changes the stage', async () => {
      const { id } = await contracted();
      push.sent.length = 0;
      clock.set(new Date(DUE_AT.getTime() - 1000));
      await scheduler.runDue(clock.now());
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(0);

      clock.set(DUE_AT);
      await scheduler.runDue(clock.now());
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(1);
      expect(pushesTo(OTHER, DUE_TEXT)[0].data).toMatchObject({
        targetKind: 'GUIDE',
        targetId: id,
        role: 'CREATOR',
      });
      expect(pushesTo(USER_A, DUE_TEXT)).toHaveLength(0);
      expect(await stageOf(id)).toBe('CONTRACTED');

      // 같은 작업이 다시 돌아도 알림은 한 번이다.
      await scheduler.registry.run('draft-due-reminder', {
        collaborationId: id,
      });
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(1);
    });

    it('also reminds while the guide is requested but no draft is submitted (GUIDED)', async () => {
      const { id } = await guided();
      push.sent.length = 0;
      clock.set(DUE_AT);
      await scheduler.runDue(clock.now());
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(1);
      expect(await stageOf(id)).toBe('GUIDED');
    });

    it('does not remind the creator once v1 is submitted', async () => {
      const { id } = await guided();
      await submit(id);
      push.sent.length = 0;
      clock.set(DUE_AT);
      await scheduler.runDue(clock.now());
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(0);
      expect(await stageOf(id)).toBe('REVIEWING');
    });

    it('stays silent for a halted collaboration', async () => {
      const { id } = await contracted();
      // 멈추면 작업이 지워지지만, 지워지지 못한 작업이 돌아도 알리지 않는다.
      await ops('halt', '--collaboration', id);
      push.sent.length = 0;
      await scheduler.registry.run('draft-due-reminder', {
        collaborationId: id,
      });
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(0);
      expect(await stageOf(id)).toBe('HALTED');
    });

    it('cancels the reminder on a halt and registers it again when the contract is resumed to CONTRACTED', async () => {
      const { id } = await contracted();
      await ops('halt', '--collaboration', id);
      expect(
        scheduler.pending().filter((j) => j.jobKey === `draft-due:${id}`),
      ).toHaveLength(0);

      const resumed = await ops('resume', '--collaboration', id);
      expect(resumed.exitCode).toBe(0);
      expect(await stageOf(id)).toBe('CONTRACTED');
      expect(jobsOf(`draft-due:${id}`)).toEqual([
        expect.objectContaining({
          name: 'draft-due-reminder',
          payload: { collaborationId: id },
          runAt: DUE_AT,
          status: 'pending',
        }),
      ]);
    });

    it('registers it again on resume to GUIDED and runs right away when the due time has passed, still sending once', async () => {
      const { id } = await guided();
      clock.set(new Date(DUE_AT.getTime() + DAY));
      await scheduler.runDue(clock.now());
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(1);

      await ops('halt', '--collaboration', id);
      expect((await ops('resume', '--collaboration', id)).exitCode).toBe(0);
      expect(await stageOf(id)).toBe('GUIDED');
      expect(
        scheduler.pending().filter((j) => j.jobKey === `draft-due:${id}`),
      ).toHaveLength(1);
      await scheduler.runDue(clock.now());
      // 이미 한 번 보냈으므로 다시 보내지 않는다.
      expect(pushesTo(OTHER, DUE_TEXT)).toHaveLength(1);
    });

    it('does not register the reminder again when the contract is resumed to a later stage', async () => {
      const { id } = await guided();
      await submit(id);
      await ops('halt', '--collaboration', id);
      await ops('resume', '--collaboration', id);
      expect(await stageOf(id)).toBe('REVIEWING');
      expect(
        scheduler.pending().filter((j) => j.jobKey === `draft-due:${id}`),
      ).toHaveLength(0);
    });
  });

  describe('brand reminder 3 days after a draft', () => {
    // 제출 11-11 12:00 KST, 3일 뒤 날짜의 10:00 KST.
    const REMIND_AT = new Date('2026-11-14T01:00:00.000Z');
    const REMIND_TEXT = '하루 한 컵님의 초안 v1이 확인을 기다리고 있어요.';

    it('reminds the brand once at 10:00 Korea time 3 days after the submission when nobody reacted', async () => {
      const { id } = await guided();
      const made = await submit(id);
      push.sent.length = 0;
      clock.set(new Date(REMIND_AT.getTime() - 1000));
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(0);

      clock.set(REMIND_AT);
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(1);
      expect(pushesTo(USER_A, REMIND_TEXT)[0].data).toMatchObject({
        targetKind: 'DRAFT_REVIEW',
        targetId: made.draftId,
        role: 'BRAND',
      });
      expect(await stageOf(id)).toBe('REVIEWING');

      // 같은 작업이 다시 돌아도 한 번이다.
      await scheduler.registry.run('draft-brand-reminder', {
        collaborationId: id,
        draftId: made.draftId,
      });
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(1);
    });

    it('does not remind the brand after a brand comment', async () => {
      const { id } = await guided();
      const made = await submit(id);
      await comment(made.draftId).expect(201);
      push.sent.length = 0;
      clock.set(REMIND_AT);
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(0);
      expect(await stageOf(id)).toBe('REVIEWING');
    });

    it('does not remind the brand after an ad confirmation', async () => {
      const { id } = await guided();
      const made = await submit(id);
      await request(server)
        .put(`/drafts/${made.draftId}/ad-disclosure`)
        .set(authBrand)
        .send({ confirmed: true })
        .expect(200);
      push.sent.length = 0;
      clock.set(REMIND_AT);
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(0);
    });

    it('does not remind the brand after the publication was approved', async () => {
      const { id } = await guided();
      const made = await submit(id);
      for (const auth of [authCreator, authBrand]) {
        await request(server)
          .put(`/drafts/${made.draftId}/ad-disclosure`)
          .set(auth)
          .send({ confirmed: true })
          .expect(200);
      }
      await request(server)
        .post(`/drafts/${made.draftId}/approve`)
        .set(authBrand)
        .send({ version: 1 })
        .expect(200);
      push.sent.length = 0;
      clock.set(REMIND_AT);
      await scheduler.runDue(clock.now());
      await scheduler.registry.run('draft-brand-reminder', {
        collaborationId: id,
        draftId: made.draftId,
      });
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(0);
      expect(await stageOf(id)).toBe('APPROVED');
    });

    it('does not remind the brand about an older version once a newer one is submitted', async () => {
      const { id } = await guided({ revisionScope: 'DRAFT_1' });
      const v1 = await submit(id);
      const v2 = await submit(id);
      push.sent.length = 0;
      await scheduler.registry.run('draft-brand-reminder', {
        collaborationId: id,
        draftId: v1.draftId,
      });
      expect(pushesTo(USER_A)).toHaveLength(0);
      // 새 판본의 알림은 새 판본이 제출된 날 기준이라 그때 돈다.
      clock.set(new Date(NOON.getTime() + 3 * DAY));
      await scheduler.runDue(clock.now());
      expect(
        pushesTo(USER_A, '하루 한 컵님의 초안 v2이 확인을 기다리고 있어요.'),
      ).toHaveLength(1);
      expect(v2.draftId).not.toBe(v1.draftId);
    });
  });
});

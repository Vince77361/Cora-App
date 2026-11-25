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
      // GUIDED에서는 13이 읽기 전용(올리기로 가는 길 없음)이라 협업 진행(07)으로 이어지는 협업 목적지로 간다.
      expect(pushesTo(OTHER, DUE_TEXT)[0].data).toMatchObject({
        targetKind: 'COLLABORATION',
        targetId: id,
      });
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

    it('warns the operator when the contract copy exists but cannot be read, and stays quiet when there is no copy', async () => {
      const { id } = await contracted();
      await ops('halt', '--collaboration', id);
      // 사본이 깨져 있으면 초안 기한 알림을 다시 올리지 못한 사실을 운영자가 알아야 한다.
      await prisma.contract.updateMany({
        where: { collaborationId: id },
        data: { termsSnapshot: { broken: true } },
      });
      const warned = await ops('resume', '--collaboration', id);
      expect(warned.exitCode).toBe(1);
      expect(warned.output.join('\n')).toContain(
        '경고: 초안 기한 알림을 다시 올리지 못했어요',
      );
      // 협업은 다시 열렸다(알림 하나 때문에 재개를 되돌리지 않는다).
      expect(await stageOf(id)).toBe('CONTRACTED');

      // 체결된 사본이 아예 없는 협업(신고 시험 데이터 등)은 조용히 넘어간다.
      await ops('halt', '--collaboration', id);
      await prisma.contract.updateMany({
        where: { collaborationId: id },
        data: { status: 'VOIDED' },
      });
      expect((await ops('resume', '--collaboration', id)).exitCode).toBe(0);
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

    it('registers the brand reminder again when a halted collaboration is resumed to REVIEWING', async () => {
      const { id } = await guided();
      const made = await submit(id);
      await ops('halt', '--collaboration', id);
      push.sent.length = 0;
      // 멈춰 있는 동안 알림 시각이 지나면 처리기가 건너뛰어 작업이 끝난다(알림은 가지 않는다).
      clock.set(new Date(REMIND_AT.getTime() + 60 * 60 * 1000));
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(0);

      expect((await ops('resume', '--collaboration', id)).exitCode).toBe(0);
      expect(await stageOf(id)).toBe('REVIEWING');
      // 시각이 이미 지났으니 다시 올린 작업이 바로 돌고, 같은 작업이 또 돌아도 알림은 한 번이다.
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(1);
      expect(pushesTo(USER_A, REMIND_TEXT)[0].data).toMatchObject({
        targetId: made.draftId,
      });
      await scheduler.registry.run('draft-brand-reminder', {
        collaborationId: id,
        draftId: made.draftId,
      });
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(1);
    });

    it('does not remind the brand after a resume when the brand already reacted', async () => {
      const { id } = await guided();
      const made = await submit(id);
      await comment(made.draftId).expect(201);
      await ops('halt', '--collaboration', id);
      await ops('resume', '--collaboration', id);
      push.sent.length = 0;
      clock.set(new Date(REMIND_AT.getTime() + 60 * 60 * 1000));
      await scheduler.runDue(clock.now());
      expect(pushesTo(USER_A, REMIND_TEXT)).toHaveLength(0);
    });

    it('registers the brand reminder only for the latest submitted version on resume', async () => {
      const { id } = await guided({ revisionScope: 'DRAFT_1' });
      const v1 = await submit(id);
      const v2 = await submit(id);
      await ops('halt', '--collaboration', id);
      clock.set(new Date(REMIND_AT.getTime() + 60 * 60 * 1000));
      await scheduler.runDue(clock.now());
      await ops('resume', '--collaboration', id);
      push.sent.length = 0;
      await scheduler.runDue(clock.now());
      const sent = pushesTo(USER_A).filter((p) => p.body.includes('확인을'));
      expect(sent).toHaveLength(1);
      expect(sent[0].data).toMatchObject({ targetId: v2.draftId });
      expect(
        jobsOf(`draft-react:${v1.draftId}`).every(
          (j) => j.status !== 'pending',
        ),
      ).toBe(true);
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

  describe('draft file cleanup 90 days after the end', () => {
    // 초안(+댓글, 승인 행)을 올린 브랜드 계약을 멈춘 뒤 강제 환급으로 끝낸다.
    async function endedWithDraft() {
      const { id } = await guided();
      const made = await submit(id);
      await comment(made.draftId).expect(201);
      await ops('halt', '--collaboration', id);
      expect((await ops('force-refund', '--collaboration', id)).exitCode).toBe(
        0,
      );
      expect(await stageOf(id)).toBe('REFUNDED');
      return { id, made };
    }

    it('removes draft files 90 days after the end and keeps comments and approvals', async () => {
      const { id, made } = await endedWithDraft();
      const job = jobsOf(`draft-cleanup:${id}`)[0];
      expect(job.runAt).toEqual(new Date(NOON.getTime() + 90 * DAY));

      clock.set(new Date(job.runAt.getTime() - 1000));
      await scheduler.runDue(clock.now());
      expect(storage.removed).toEqual([]);

      clock.set(job.runAt);
      await scheduler.runDue(clock.now());
      const paths = made.uploads.map((u) => u.path);
      expect(storage.removed).toEqual([{ bucket: 'drafts', paths }]);
      const version = await prisma.draftVersion.findUniqueOrThrow({
        where: { id: made.draftId },
      });
      expect(version).toMatchObject({
        status: 'SUBMITTED',
        filesPurgedAt: job.runAt,
      });
      expect(
        await prisma.draftComment.count({
          where: { draftVersionId: made.draftId },
        }),
      ).toBe(1);
      expect(
        await prisma.draftApproval.count({
          where: { draftVersionId: made.draftId },
        }),
      ).toBe(1);
      // 파일 행은 남긴다(경로 기록). 판본 응답이 filesPurged로 알린다.
      expect(await prisma.draftFile.count()).toBe(paths.length);
      const shown = await request(server)
        .get(`/drafts/${made.draftId}`)
        .set(authCreator)
        .expect(200);
      expect(shown.body).toMatchObject({ filesPurged: true });
      expect((shown.body as { comments: unknown[] }).comments).toHaveLength(1);
    });

    it('also cleans up when only an abandoned version still has file rows (its file removal had failed)', async () => {
      const { id } = await guided();
      const started = (
        await request(server)
          .post(`/collaborations/${id}/drafts`)
          .set(authCreator)
          .send(REEL)
          .expect(201)
      ).body as { draftId: string; uploads: { path: string }[] };
      // 새 판본으로 넘어가며 파일을 지우려다 Storage 오류로 못 지운 경우를 흉내 낸다: 판본만 버려지고 파일 행이 남는다.
      await prisma.draftVersion.update({
        where: { id: started.draftId },
        data: { status: 'ABANDONED' },
      });
      await ops('halt', '--collaboration', id);
      expect((await ops('force-refund', '--collaboration', id)).exitCode).toBe(
        0,
      );
      const job = jobsOf(`draft-cleanup:${id}`)[0];
      expect(job.runAt).toEqual(new Date(NOON.getTime() + 90 * DAY));

      clock.set(job.runAt);
      await scheduler.runDue(clock.now());
      expect(storage.removed).toEqual([
        { bucket: 'drafts', paths: started.uploads.map((u) => u.path) },
      ]);
      expect(
        (
          await prisma.draftVersion.findUniqueOrThrow({
            where: { id: started.draftId },
          })
        ).filesPurgedAt,
      ).toEqual(job.runAt);
    });

    it('does nothing more when the cleanup job runs twice', async () => {
      const { id, made } = await endedWithDraft();
      clock.set(new Date(NOON.getTime() + 90 * DAY));
      await scheduler.runDue(clock.now());
      const stamped = (
        await prisma.draftVersion.findUniqueOrThrow({
          where: { id: made.draftId },
        })
      ).filesPurgedAt;
      expect(storage.removed).toHaveLength(1);

      clock.set(new Date(NOON.getTime() + 100 * DAY));
      await scheduler.registry.run('draft-file-cleanup', {
        collaborationId: id,
      });
      expect(storage.removed).toHaveLength(1);
      expect(
        (
          await prisma.draftVersion.findUniqueOrThrow({
            where: { id: made.draftId },
          })
        ).filesPurgedAt,
      ).toEqual(stamped);
    });

    it('does not touch the files of a collaboration that is still going, even when its job runs (a rolled back ending)', async () => {
      const { id } = await guided();
      const made = await submit(id);
      await scheduler.schedule(
        'draft-file-cleanup',
        { collaborationId: id },
        NOON,
        `draft-cleanup:${id}`,
      );
      clock.set(new Date(NOON.getTime() + 120 * DAY));
      await scheduler.registry.run('draft-file-cleanup', {
        collaborationId: id,
      });
      expect(storage.removed).toEqual([]);
      expect(
        (
          await prisma.draftVersion.findUniqueOrThrow({
            where: { id: made.draftId },
          })
        ).filesPurgedAt,
      ).toBeNull();
    });

    it('waits for the 90th day after the ending when the job runs early, then purges', async () => {
      const { id, made } = await endedWithDraft();
      // 처음 올린 작업이 실제 끝남보다 일찍 도는 경우(롤백된 끝남이 남긴 작업)를 흉내 낸다.
      await scheduler.registry.run('draft-file-cleanup', {
        collaborationId: id,
      });
      expect(storage.removed).toEqual([]);
      const later = scheduler
        .pending()
        .find((j) => j.jobKey.startsWith(`draft-cleanup:${id}:`));
      expect(later?.runAt).toEqual(new Date(NOON.getTime() + 90 * DAY));
      clock.set(later?.runAt ?? NOON);
      await scheduler.runDue(clock.now());
      expect(storage.removed).toHaveLength(1);
      expect(
        (
          await prisma.draftVersion.findUniqueOrThrow({
            where: { id: made.draftId },
          })
        ).filesPurgedAt,
      ).not.toBeNull();
    });
  });
});

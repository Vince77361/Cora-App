import { Prisma } from '@prisma/client';
import { TrackingLinksRepository } from '../../src/collab/tracking-links/tracking-links.repository';
import { TrackingLinksService } from '../../src/collab/tracking-links/tracking-links.service';
import { RetentionPurgeService } from '../../src/money/settlements/retention-purge.service';
import { SettlementsRepository } from '../../src/money/settlements/settlements.repository';
import { prisma } from './setup-db';

const OWNER = '99999999-9999-4999-8999-999999999991';
const CREATOR = '99999999-9999-4999-8999-999999999992';
const NOW = new Date('2026-12-20T20:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY_MS);

// 정산 확정 30일 뒤 정리(유튜브 수치 비우기, 블로그 클릭 행 지우기)가 진짜 쿼리로 맞게 고르고 비우는지 본다.
describe('retention purge', () => {
  let storeId: string;
  let service: RetentionPurgeService;
  let seq = 0;

  beforeEach(async () => {
    seq = 0;
    await prisma.user.createMany({
      data: [
        { id: OWNER, role: 'STORE' },
        { id: CREATOR, role: 'CREATOR' },
      ],
    });
    storeId = (await prisma.store.create({ data: { ownerId: OWNER } })).id;
    service = new RetentionPurgeService(
      new SettlementsRepository(prisma as never),
      new TrackingLinksService(
        new TrackingLinksRepository(prisma as never),
        null as never,
        null as never,
        null as never,
        null as never,
        null as never,
        null as never,
        null as never,
      ),
    );
  });

  async function seedShorts(opts: {
    status?: 'CONFIRMED' | 'UNCONFIRMED' | 'DISPUTED';
    confirmedDaysAgo?: number | null;
    platform?: 'YOUTUBE' | 'INSTAGRAM';
  }) {
    seq += 1;
    const platform = opts.platform ?? 'YOUTUBE';
    const status = opts.status ?? 'CONFIRMED';
    const confirmedAt =
      opts.confirmedDaysAgo === null
        ? null
        : daysAgo(opts.confirmedDaysAgo ?? 31);
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'SETTLED',
        commissionerId: OWNER,
        creatorId: CREATOR,
        storeId,
        terms: {},
        settlementMethod: 'PER_VIEW',
        platform,
        postKey: `post-${seq}`,
      },
    });
    const metrics: Prisma.InputJsonValue = {
      views: 900,
      viewsMetricName: 'viewCount',
      likes: 12,
      observedAt: '2026-11-10T00:00:00.000Z',
    };
    await prisma.viewSnapshot.createMany({
      data: [
        {
          collaborationId: collaboration.id,
          dayIndex: 0,
          takenAt: NOW,
          views: 100,
          metrics,
        },
        {
          collaborationId: collaboration.id,
          dayIndex: 7,
          takenAt: NOW,
          views: 900,
          metrics,
        },
        // 못 읽은 날. 이미 비어 있다.
        {
          collaborationId: collaboration.id,
          dayIndex: 3,
          takenAt: NOW,
          views: null,
        },
      ],
    });
    await prisma.settlement.create({
      data: {
        collaborationId: collaboration.id,
        finalViews: 900,
        payoutAmount: 1800,
        refundAmount: 58200,
        fixedCashAmount: 0,
        viewPayAmount: 1800,
        usualViews: 300,
        multiplierTenths: 30,
        usualReadAt: NOW,
        status,
        settledAt: status === 'CONFIRMED' ? confirmedAt : null,
        confirmedAt,
        confirmedBy: status === 'CONFIRMED' ? 'AUTO' : null,
      },
    });
    return collaboration.id;
  }

  async function settlementOf(collaborationId: string) {
    return prisma.settlement.findUniqueOrThrow({ where: { collaborationId } });
  }
  const snapshotsOf = (collaborationId: string) =>
    prisma.viewSnapshot.findMany({
      where: { collaborationId },
      orderBy: { dayIndex: 'asc' },
    });

  it('clears the Shorts numbers 31 days after confirmation but keeps the money', async () => {
    const id = await seedShorts({ confirmedDaysAgo: 31 });
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 1,
      clicksDeleted: 0,
    });
    const settlement = await settlementOf(id);
    expect(settlement).toMatchObject({
      finalViews: null,
      multiplierTenths: null,
      payoutAmount: 1800,
      refundAmount: 58200,
      viewPayAmount: 1800,
      fixedCashAmount: 0,
      status: 'CONFIRMED',
    });
    for (const snapshot of await snapshotsOf(id)) {
      expect(snapshot.views).toBeNull();
      expect(snapshot.metrics).toBeNull();
    }
    // 날 줄은 남는다(몇 번째 날을 쟀는지는 숫자가 아니다).
    expect(await snapshotsOf(id)).toHaveLength(3);
  });

  it('keeps a Shorts confirmed 29 days ago and clears one confirmed exactly 30 days ago', async () => {
    const young = await seedShorts({ confirmedDaysAgo: 29 });
    const edge = await seedShorts({ confirmedDaysAgo: 30 });
    await expect(service.run(NOW)).resolves.toMatchObject({
      youtubeCleared: 1,
    });
    expect((await settlementOf(young)).finalViews).toBe(900);
    expect((await snapshotsOf(young))[2].views).toBe(900);
    expect((await settlementOf(edge)).finalViews).toBeNull();
  });

  it('never clears an unconfirmed or disputed Shorts however old', async () => {
    const unconfirmed = await seedShorts({
      status: 'UNCONFIRMED',
      confirmedDaysAgo: null,
    });
    // 이의가 길어져 확정 시각 없이 오래 남은 경우. 확정이 아니면 날짜와 상관없이 남긴다.
    const disputed = await seedShorts({
      status: 'DISPUTED',
      confirmedDaysAgo: 90,
    });
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 0,
      clicksDeleted: 0,
    });
    for (const id of [unconfirmed, disputed]) {
      expect((await settlementOf(id)).finalViews).toBe(900);
      expect((await snapshotsOf(id))[2].views).toBe(900);
    }
  });

  it('does not clear the snapshots of a collaboration whose settlement is not confirmed, even if asked', async () => {
    const unconfirmed = await seedShorts({
      status: 'UNCONFIRMED',
      confirmedDaysAgo: null,
    });
    await new SettlementsRepository(prisma as never).clearYoutubeStats([
      unconfirmed,
    ]);
    expect((await snapshotsOf(unconfirmed))[2].views).toBe(900);
    expect((await settlementOf(unconfirmed)).finalViews).toBe(900);
  });

  it('leaves other platforms alone and skips rows that are already cleared', async () => {
    const instagram = await seedShorts({
      platform: 'INSTAGRAM',
      confirmedDaysAgo: 60,
    });
    const shorts = await seedShorts({ confirmedDaysAgo: 60 });
    await expect(service.run(NOW)).resolves.toMatchObject({
      youtubeCleared: 1,
    });
    expect((await settlementOf(instagram)).finalViews).toBe(900);
    expect((await settlementOf(shorts)).finalViews).toBeNull();
    // 두 번째 실행은 이미 비운 협업을 건너뛴다.
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 0,
      clicksDeleted: 0,
    });
  });

  it('deletes blog click rows after 30 days and keeps the cumulative snapshot and settlement numbers', async () => {
    const old = await seedBlog({ confirmedDaysAgo: 31 });
    const young = await seedBlog({ confirmedDaysAgo: 29 });
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 0,
      clicksDeleted: 2,
    });
    expect(await clicksOf(old)).toBe(0);
    expect(await clicksOf(young)).toBe(2);
    // 누적 수는 스냅샷과 정산에 남는다.
    expect((await settlementOf(old)).finalViews).toBe(2);
    expect((await snapshotsOf(old))[0].views).toBe(2);
    await expect(service.run(NOW)).resolves.toMatchObject({
      clicksDeleted: 0,
    });
  });

  // 정산 행 없이 끝난 협업. 운영 명령 force-refund(FUNDED·COUNTING → REFUNDED)와 납품 불인정 resolve-delivery reject(HALTED → REFUNDED)가
  // 이렇게 끝낸다. 끝난 시각은 협업 행의 updatedAt이라 시험은 그 열을 직접 정한다.
  async function seedEnded(opts: {
    stage: 'REFUNDED' | 'CANCELLED' | 'COUNTING' | 'HALTED';
    endedDaysAgo: number;
    kind?: 'shorts' | 'blog';
    settlement?: 'UNCONFIRMED' | 'DISPUTED';
  }) {
    seq += 1;
    const shorts = (opts.kind ?? 'shorts') === 'shorts';
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: opts.stage,
        stageBeforeHalt: opts.stage === 'HALTED' ? 'COUNTING' : null,
        commissionerId: OWNER,
        creatorId: CREATOR,
        storeId,
        terms: {},
        settlementMethod: 'PER_VIEW',
        platform: shorts ? 'YOUTUBE' : null,
        postKey: shorts ? `ended-${seq}` : null,
        updatedAt: daysAgo(opts.endedDaysAgo),
      },
    });
    await prisma.viewSnapshot.create({
      data: {
        collaborationId: collaboration.id,
        dayIndex: 1,
        takenAt: daysAgo(opts.endedDaysAgo + 1),
        views: 500,
        metrics: { views: 500, viewsMetricName: 'viewCount' },
      },
    });
    if (!shorts) {
      const link = await prisma.trackingLink.create({
        data: {
          collaborationId: collaboration.id,
          code: `ended-${seq}-abcdefg`,
          destinationUrl: 'https://map.naver.com/p/entry/place/1',
        },
      });
      await prisma.trackingClick.create({
        data: {
          trackingLinkId: link.id,
          day: new Date('2026-11-01'),
          fingerprint: 'f1',
        },
      });
    }
    if (opts.settlement) {
      await prisma.settlement.create({
        data: {
          collaborationId: collaboration.id,
          finalViews: 500,
          payoutAmount: 1000,
          refundAmount: 0,
          status: opts.settlement,
        },
      });
    }
    // 협업 행을 더 고치면 updatedAt이 바뀌므로 만든 뒤 값을 다시 고정한다.
    await prisma.$executeRaw`UPDATE collaborations SET updated_at = ${daysAgo(opts.endedDaysAgo)} WHERE id = ${collaboration.id}::uuid`;
    return collaboration.id;
  }

  it('clears the Shorts numbers of a force-refunded collaboration that has no settlement once it ended more than 30 days ago', async () => {
    const old = await seedEnded({ stage: 'REFUNDED', endedDaysAgo: 31 });
    const young = await seedEnded({ stage: 'REFUNDED', endedDaysAgo: 29 });
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 1,
      clicksDeleted: 0,
    });
    expect((await snapshotsOf(old))[0]).toMatchObject({
      views: null,
      metrics: null,
    });
    expect((await snapshotsOf(young))[0].views).toBe(500);
    expect(await prisma.settlement.count()).toBe(0);
  });

  it('clears the numbers of a collaboration whose delivery was rejected (halted, then refunded) and of a cancelled one', async () => {
    const rejected = await seedEnded({ stage: 'REFUNDED', endedDaysAgo: 40 });
    const cancelled = await seedEnded({ stage: 'CANCELLED', endedDaysAgo: 40 });
    await expect(service.run(NOW)).resolves.toMatchObject({
      youtubeCleared: 2,
    });
    expect((await snapshotsOf(rejected))[0].views).toBeNull();
    expect((await snapshotsOf(cancelled))[0].views).toBeNull();
  });

  it('deletes the click rows of a blog collaboration that ended without a settlement', async () => {
    const old = await seedEnded({
      stage: 'REFUNDED',
      endedDaysAgo: 35,
      kind: 'blog',
    });
    const young = await seedEnded({
      stage: 'REFUNDED',
      endedDaysAgo: 10,
      kind: 'blog',
    });
    await expect(service.run(NOW)).resolves.toMatchObject({
      clicksDeleted: 1,
    });
    expect(await clicksOf(old)).toBe(0);
    expect(await clicksOf(young)).toBe(1);
  });

  it('never touches a collaboration that has not ended or whose settlement is still open', async () => {
    const counting = await seedEnded({ stage: 'COUNTING', endedDaysAgo: 90 });
    const halted = await seedEnded({ stage: 'HALTED', endedDaysAgo: 90 });
    const openRefunded = await seedEnded({
      stage: 'REFUNDED',
      endedDaysAgo: 90,
      settlement: 'DISPUTED',
    });
    await expect(service.run(NOW)).resolves.toEqual({
      youtubeCleared: 0,
      clicksDeleted: 0,
    });
    for (const id of [counting, halted, openRefunded]) {
      expect((await snapshotsOf(id))[0].views).toBe(500);
    }
    expect((await settlementOf(openRefunded)).finalViews).toBe(500);
  });

  async function seedBlog(opts: { confirmedDaysAgo: number }) {
    seq += 1;
    const confirmedAt = daysAgo(opts.confirmedDaysAgo);
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'SETTLED',
        commissionerId: OWNER,
        creatorId: CREATOR,
        storeId,
        terms: {},
        settlementMethod: 'PER_VIEW',
        platform: null,
      },
    });
    const link = await prisma.trackingLink.create({
      data: {
        collaborationId: collaboration.id,
        code: `code-${seq}-abcdefg`,
        destinationUrl: 'https://map.naver.com/p/entry/place/1',
      },
    });
    await prisma.trackingClick.createMany({
      data: [
        {
          trackingLinkId: link.id,
          day: new Date('2026-11-01'),
          fingerprint: 'f1',
        },
        {
          trackingLinkId: link.id,
          day: new Date('2026-11-02'),
          fingerprint: 'f2',
        },
      ],
    });
    await prisma.viewSnapshot.create({
      data: {
        collaborationId: collaboration.id,
        dayIndex: 7,
        takenAt: NOW,
        views: 2,
      },
    });
    await prisma.settlement.create({
      data: {
        collaborationId: collaboration.id,
        finalViews: 2,
        payoutAmount: 400,
        refundAmount: 100,
        status: 'CONFIRMED',
        settledAt: confirmedAt,
        confirmedAt,
        confirmedBy: 'AUTO',
      },
    });
    return collaboration.id;
  }
  const clicksOf = (collaborationId: string) =>
    prisma.trackingClick.count({
      where: { trackingLink: { collaborationId } },
    });
});

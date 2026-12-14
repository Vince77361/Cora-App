import { Collaboration, ContentFormat, Settlement } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { SettlementFinishService } from './settlement-finish.service';

const COLLAB = '44444444-4444-4444-8444-444444444444';
const NOW = new Date('2026-12-08T03:00:00.000Z');

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

function build(format: ContentFormat) {
  const saved: Array<{
    settlementId: string;
    usualViews: number | null;
    multiplierTenths: number | null;
    readAt: Date;
  }> = [];
  const averageReads: string[] = [];
  const handleReads: string[] = [];
  const repository = {
    saveUsualViews: (
      settlementId: string,
      values: {
        usualViews: number | null;
        multiplierTenths: number | null;
        readAt: Date;
      },
    ) => {
      saved.push({ settlementId, ...values });
      return Promise.resolve(true);
    },
  };
  const viewCount = {
    readAccountAverage: (handle: string) => {
      averageReads.push(handle);
      return Promise.resolve(4000);
    },
  };
  const stores = {
    getInstagramHandle: (storeId: string) => {
      handleReads.push(storeId);
      return Promise.resolve('haru_cup');
    },
  };
  const service = new SettlementFinishService(
    repository as never,
    {} as never,
    viewCount as never,
    { notify: () => Promise.resolve() } as never,
    { findByKey: () => Promise.resolve(null) } as never,
    { findByKey: () => Promise.resolve(null) } as never,
    stores as never,
    new FixedClock(),
  );
  const collaboration = {
    id: COLLAB,
    storeId: '55555555-5555-4555-8555-555555555555',
    commissionerId: '66666666-6666-4666-8666-666666666666',
    creatorId: '22222222-2222-4222-8222-222222222222',
    settlementMethod: 'PER_VIEW',
    submittedUrl: 'https://example.com/post',
    terms: {
      format,
      pieces: 1,
      fixedCash: 0,
      viewRatePerThousand: 2000,
      perViewCap: 60000,
    },
  } as unknown as Collaboration;
  const settlement = {
    id: '77777777-7777-4777-8777-777777777777',
    usualReadAt: null,
    finalViews: 12500,
    payoutAmount: 0,
    refundAmount: 0,
  } as unknown as Settlement;
  return {
    service,
    collaboration,
    settlement,
    saved,
    averageReads,
    handleReads,
  };
}

describe('SettlementFinishService usual views', () => {
  it("does not compare TikTok collaborations with the store's Instagram average", async () => {
    const {
      service,
      collaboration,
      settlement,
      saved,
      averageReads,
      handleReads,
    } = build('TIKTOK_VIDEO');

    await service.finish(collaboration, settlement);

    // 다른 플랫폼 값끼리 비교하지 않는다(2단계 설계 Ruling 5): 읽지도 않고, 읽은 것으로 기록해 다시 읽지 않게 한다.
    expect(averageReads).toEqual([]);
    expect(handleReads).toEqual([]);
    expect(saved).toEqual([
      {
        settlementId: settlement.id,
        usualViews: null,
        multiplierTenths: null,
        readAt: NOW,
      },
    ]);
  });

  it("does not compare blog clicks with the store's Instagram average", async () => {
    const {
      service,
      collaboration,
      settlement,
      saved,
      averageReads,
      handleReads,
    } = build('BLOG');

    await service.finish(collaboration, settlement);

    // 클릭 수와 인스타그램 조회수는 비교할 수 없다: 읽지도 않고, 읽은 것(값 없음)으로 기록해 다시 읽지 않게 한다.
    expect(averageReads).toEqual([]);
    expect(handleReads).toEqual([]);
    expect(saved).toEqual([
      {
        settlementId: settlement.id,
        usualViews: null,
        multiplierTenths: null,
        readAt: NOW,
      },
    ]);
  });

  it('does not compare Threads collaborations either', async () => {
    const { service, collaboration, settlement, saved, averageReads } =
      build('THREADS_POST');

    await service.finish(collaboration, settlement);

    expect(averageReads).toEqual([]);
    expect(saved).toHaveLength(1);
    expect(saved[0].usualViews).toBeNull();
  });

  it('still compares Instagram collaborations with the store average', async () => {
    const { service, collaboration, settlement, saved, averageReads } =
      build('REELS');

    await service.finish(collaboration, settlement);

    expect(averageReads).toEqual(['haru_cup']);
    // 12500 / 4000 = 3.125 → 31
    expect(saved).toEqual([
      {
        settlementId: settlement.id,
        usualViews: 4000,
        multiplierTenths: 31,
        readAt: NOW,
      },
    ]);
  });

  it("still compares shorts collaborations with the store's Instagram average as before", async () => {
    const { service, collaboration, settlement, saved, averageReads } =
      build('SHORTS');

    await service.finish(collaboration, settlement);

    // 쇼츠는 2단계가 건드리지 않는다: 새 길(틱톡·스레드)만 비교에서 빠진다.
    expect(averageReads).toEqual(['haru_cup']);
    expect(saved).toEqual([
      {
        settlementId: settlement.id,
        usualViews: 4000,
        multiplierTenths: 31,
        readAt: NOW,
      },
    ]);
  });
});

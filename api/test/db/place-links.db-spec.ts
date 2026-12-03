import { PlaceLinksRepository } from '../../src/matching/place-links/place-links.repository';
import type { PlaceSignals } from '../../src/matching/place-links/place-score';
import { prisma } from './setup-db';

const OWNER_A = '66666666-6666-4666-8666-666666666661';
const OWNER_B = '66666666-6666-4666-8666-666666666662';
const OWNER_C = '66666666-6666-4666-8666-666666666663';

const repo = new PlaceLinksRepository(prisma as never);

const SIGNALS: PlaceSignals = {
  refName: '한그릇 라멘',
  refAddress: '서울 성동구 아차산로 1',
  distanceM: 12,
  name: 'SAME',
  road: 'SAME',
  phone: 'SAME',
  handle: false,
  franchise: false,
  rulesVersion: 1,
};

type Row = Parameters<PlaceLinksRepository['upsert']>[0];

function rowFor(storeId: string, over: Partial<Row> = {}): Row {
  return {
    storeId,
    source: 'NAVER_PLACE',
    externalId: '1234567',
    method: 'SCORE_AUTO',
    status: 'LINKED',
    score: 90,
    signals: SIGNALS,
    evidenceUrl: 'https://blog.naver.com/someone/1',
    confirmedBy: null,
    confirmedAt: null,
    ...over,
  };
}

let storeA: string;
let storeB: string;
let storeC: string;

beforeEach(async () => {
  // 각 테스트 전에 setup-db가 모든 테이블을 비우므로 기준 데이터를 여기서 다시 만든다.
  await prisma.user.createMany({
    data: [
      { id: OWNER_A, role: 'STORE' },
      { id: OWNER_B, role: 'STORE' },
      { id: OWNER_C, role: 'STORE' },
    ],
  });
  storeA = (await prisma.store.create({ data: { ownerId: OWNER_A } })).id;
  storeB = (await prisma.store.create({ data: { ownerId: OWNER_B } })).id;
  storeC = (await prisma.store.create({ data: { ownerId: OWNER_C } })).id;
});

describe('store place links', () => {
  it('allows a place to be LINKED to one store only', async () => {
    const first = await repo.upsert(rowFor(storeA));
    expect(first).not.toBe('LINKED_ELSEWHERE');
    await expect(repo.upsert(rowFor(storeB))).resolves.toBe('LINKED_ELSEWHERE');
    expect(await repo.findByKey(storeB, 'NAVER_PLACE', '1234567')).toBeNull();
    expect(
      await repo.findLinkedElsewhere('NAVER_PLACE', '1234567', storeB),
    ).toBe(true);
    expect(
      await repo.findLinkedElsewhere('NAVER_PLACE', '1234567', storeA),
    ).toBe(false);
  });

  it('allows the same place to be PENDING for two stores', async () => {
    const a = await repo.upsert(rowFor(storeA, { status: 'PENDING' }));
    const b = await repo.upsert(rowFor(storeB, { status: 'PENDING' }));
    expect(a).not.toBe('LINKED_ELSEWHERE');
    expect(b).not.toBe('LINKED_ELSEWHERE');
    // 둘 다 대기이므로 다른 가게에 연결된 것이 아니다.
    expect(
      await repo.findLinkedElsewhere('NAVER_PLACE', '1234567', storeB),
    ).toBe(false);
  });

  it('keeps one row per store and place and updates it in place', async () => {
    const created = await repo.upsert(
      rowFor(storeA, { status: 'PENDING', method: 'CONFIRM_CARD', score: 60 }),
    );
    const confirmedAt = new Date('2026-12-03T01:00:00.000Z');
    const updated = await repo.upsert(
      rowFor(storeA, {
        status: 'LINKED',
        method: 'CONFIRM_CARD',
        score: 60,
        confirmedBy: OWNER_A,
        confirmedAt,
      }),
    );
    if (created === 'LINKED_ELSEWHERE' || updated === 'LINKED_ELSEWHERE') {
      throw new Error('unexpected conflict');
    }
    expect(updated.id).toBe(created.id);
    expect(updated.status).toBe('LINKED');
    expect(updated.confirmedBy).toBe(OWNER_A);
    expect(updated.confirmedAt?.toISOString()).toBe(confirmedAt.toISOString());
    expect(updated.signals).toEqual(SIGNALS);
    expect(await prisma.storePlaceLink.count()).toBe(1);
  });

  it('treats a LINKED conflict on an existing row as LINKED_ELSEWHERE', async () => {
    await repo.upsert(rowFor(storeA));
    await repo.upsert(rowFor(storeB, { status: 'PENDING' }));
    // 대기 줄을 LINKED로 올리려는데 그 사이 다른 가게가 먼저 LINKED가 된 경우다.
    await expect(repo.upsert(rowFor(storeB))).resolves.toBe('LINKED_ELSEWHERE');
    const stillPending = await repo.findByKey(storeB, 'NAVER_PLACE', '1234567');
    expect(stillPending?.status).toBe('PENDING');
  });

  it('rejects a score outside 0..100 and an empty external id', async () => {
    await expect(repo.upsert(rowFor(storeA, { score: 101 }))).rejects.toThrow();
    await expect(repo.upsert(rowFor(storeA, { score: -1 }))).rejects.toThrow();
    await expect(
      repo.upsert(rowFor(storeA, { externalId: '' })),
    ).rejects.toThrow();
    await expect(
      repo.upsert(rowFor(storeA, { externalId: 'x'.repeat(501) })),
    ).rejects.toThrow();
    await expect(
      repo.upsert(rowFor(storeA, { externalId: 'x'.repeat(500), score: 100 })),
    ).resolves.toBeDefined();
  });

  it('keeps ids that differ only by case as separate places', async () => {
    await repo.upsert(
      rowFor(storeA, { source: 'GOOGLE_PLACE', externalId: 'ChIJabc' }),
    );
    await expect(
      repo.upsert(
        rowFor(storeB, { source: 'GOOGLE_PLACE', externalId: 'ChIJABC' }),
      ),
    ).resolves.not.toBe('LINKED_ELSEWHERE');
  });

  it('lists pending rows newest first for the given store only', async () => {
    const old = await prisma.storePlaceLink.create({
      data: {
        ...toCreate(rowFor(storeA, { status: 'PENDING', externalId: '1' })),
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    });
    const recent = await prisma.storePlaceLink.create({
      data: {
        ...toCreate(rowFor(storeA, { status: 'PENDING', externalId: '2' })),
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    });
    await repo.upsert(rowFor(storeA, { status: 'REJECTED', externalId: '3' }));
    await repo.upsert(rowFor(storeB, { status: 'PENDING', externalId: '4' }));

    const list = await repo.listPending(storeA, 10);
    expect(list.map((l) => l.id)).toEqual([recent.id, old.id]);
    expect((await repo.listPending(storeA, 1)).map((l) => l.id)).toEqual([
      recent.id,
    ]);
  });

  it('finds owned rows only for the owning store', async () => {
    const row = await repo.upsert(rowFor(storeA, { status: 'PENDING' }));
    if (row === 'LINKED_ELSEWHERE') throw new Error('unexpected conflict');
    expect((await repo.findOwned(row.id, storeA))?.id).toBe(row.id);
    expect(await repo.findOwned(row.id, storeB)).toBeNull();
  });

  it('revokes only the owner map link of NAVER_PLACE', async () => {
    await repo.upsert(
      rowFor(storeA, {
        method: 'OWNER_LINK',
        externalId: 'owner',
        score: null,
      }),
    );
    await repo.upsert(rowFor(storeA, { externalId: 'auto' }));
    await repo.upsert(
      rowFor(storeA, {
        source: 'KAKAO_PLACE',
        method: 'OWNER_LINK',
        externalId: 'kakao',
        score: null,
      }),
    );
    await repo.upsert(
      rowFor(storeB, {
        method: 'OWNER_LINK',
        externalId: 'other',
        score: null,
      }),
    );

    await repo.revokeOwnerMapLinks(storeA);

    const status = async (
      store: string,
      source: 'NAVER_PLACE' | 'KAKAO_PLACE',
      id: string,
    ) => (await repo.findByKey(store, source, id))?.status;
    expect(await status(storeA, 'NAVER_PLACE', 'owner')).toBe('REVOKED');
    expect(await status(storeA, 'NAVER_PLACE', 'auto')).toBe('LINKED');
    expect(await status(storeA, 'KAKAO_PLACE', 'kakao')).toBe('LINKED');
    expect(await status(storeB, 'NAVER_PLACE', 'other')).toBe('LINKED');
  });

  it('revokes every LINKED and PENDING row of a store but keeps REJECTED', async () => {
    await repo.upsert(rowFor(storeA, { externalId: '1' }));
    await repo.upsert(rowFor(storeA, { externalId: '2', status: 'PENDING' }));
    await repo.upsert(rowFor(storeA, { externalId: '3', status: 'REJECTED' }));
    await repo.upsert(rowFor(storeB, { externalId: '4' }));

    await repo.revokeAllForStore(storeA);

    const status = async (store: string, id: string) =>
      (await repo.findByKey(store, 'NAVER_PLACE', id))?.status;
    expect(await status(storeA, '1')).toBe('REVOKED');
    expect(await status(storeA, '2')).toBe('REVOKED');
    expect(await status(storeA, '3')).toBe('REJECTED');
    expect(await status(storeB, '4')).toBe('LINKED');
    // 해제하면 같은 장소를 다른 가게가 LINKED로 가질 수 있다.
    await expect(
      repo.upsert(rowFor(storeC, { externalId: '1' })),
    ).resolves.not.toBe('LINKED_ELSEWHERE');
  });

  it('finds same-name published stores but not the store itself or drafts', async () => {
    const publish = (id: string, name: string, over: object = {}) =>
      prisma.store.update({
        where: { id },
        data: { name, status: 'PUBLISHED', ...over },
      });
    await publish(storeA, '한그릇 라멘 성수점');
    await publish(storeB, '한그릇 라멘 강남점');
    await prisma.store.update({
      where: { id: storeC },
      data: { name: '한그릇 라멘 부산점' },
    });

    // 자신, 초안은 빠진다. 대소문자는 무시한다.
    expect(
      await repo.existsOtherPublishedSameName(storeA, '한그릇 라멘'),
    ).toEqual(['한그릇 라멘 강남점']);

    await prisma.store.update({
      where: { id: storeB },
      data: { deletedAt: new Date('2026-12-02T00:00:00.000Z') },
    });
    expect(
      await repo.existsOtherPublishedSameName(storeA, '한그릇 라멘'),
    ).toEqual([]);

    await publish(storeC, 'Cafe Onion 안국');
    expect(
      await repo.existsOtherPublishedSameName(storeA, 'cafe onion'),
    ).toEqual(['Cafe Onion 안국']);
  });

  it('treats percent and underscore in the prefix literally', async () => {
    await prisma.store.update({
      where: { id: storeB },
      data: { name: '100%카페', status: 'PUBLISHED' },
    });
    await prisma.store.update({
      where: { id: storeC },
      data: { name: '100X카페', status: 'PUBLISHED' },
    });
    expect(await repo.existsOtherPublishedSameName(storeA, '100%')).toEqual([
      '100%카페',
    ]);
  });
});

function toCreate(row: Row) {
  return {
    storeId: row.storeId,
    source: row.source,
    externalId: row.externalId,
    method: row.method,
    status: row.status,
    score: row.score,
    evidenceUrl: row.evidenceUrl,
  };
}

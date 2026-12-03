import {
  PlaceTakenError,
  StoreFields,
  StoresRepository,
} from '../../src/accounts/stores/stores.repository';
import { prisma } from './setup-db';

const OWNER_A = '55555555-5555-4555-8555-555555555551';
const OWNER_B = '55555555-5555-4555-8555-555555555552';
const OWNER_C = '55555555-5555-4555-8555-555555555553';
const KEY = 'a'.repeat(32);
const NOW = new Date('2026-11-23T03:00:00.000Z');

const repo = new StoresRepository(prisma as never);

beforeEach(async () => {
  // 각 테스트 전에 setup-db가 모든 테이블을 비우므로 기준 데이터를 여기서 다시 만든다.
  await prisma.user.createMany({
    data: [
      { id: OWNER_A, role: 'STORE' },
      { id: OWNER_B, role: 'STORE' },
      { id: OWNER_C, role: 'STORE' },
    ],
  });
});

function fieldsWith(over: Partial<StoreFields> = {}): StoreFields {
  return {
    name: '한그릇 라멘 성수점',
    category: '라멘',
    industry: 'FOOD_CAFE',
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    coverPhotoPath: null,
    signatureMenu: null,
    hours: null,
    seats: null,
    bestShootingTime: null,
    intro: null,
    tags: [],
    customerPhrases: [],
    address: '서울특별시 성동구 아차산로 1 (성수동2가)',
    latitude: 37.54,
    longitude: 127.05,
    naverPlaceKey: KEY,
    naverFilledFields: ['name', 'category', 'industry', 'address', 'region'],
    placePhone: null,
    ...over,
  };
}

function createStore(
  ownerId: string,
  data: {
    naverPlaceKey?: string | null;
    status?: 'DRAFT' | 'PUBLISHED';
    deletedAt?: Date | null;
  } = {},
) {
  return prisma.store.create({
    data: { ownerId, naverPlaceKey: KEY, ...data },
  });
}

describe('stores naver place columns', () => {
  it('defaults the new columns to empty values', async () => {
    const store = await prisma.store.create({ data: { ownerId: OWNER_A } });
    expect(store.address).toBeNull();
    expect(store.latitude).toBeNull();
    expect(store.longitude).toBeNull();
    expect(store.naverPlaceKey).toBeNull();
    expect(store.naverFilledFields).toEqual([]);
  });
});

describe('naver place key partial unique index', () => {
  it('allows several draft stores to hold the same key', async () => {
    await createStore(OWNER_A);
    await expect(createStore(OWNER_B)).resolves.toBeDefined();
    await expect(createStore(OWNER_C)).resolves.toBeDefined();
  });

  it('rejects creating a second published store with the same key', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED' });
    await expect(
      createStore(OWNER_B, { status: 'PUBLISHED' }),
    ).rejects.toThrow();
  });

  it('allows a draft store to share a key with a published one', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED' });
    await expect(createStore(OWNER_B)).resolves.toBeDefined();
  });

  it('does not let a soft-deleted published store block another one', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED', deletedAt: NOW });
    await expect(
      createStore(OWNER_B, { status: 'PUBLISHED' }),
    ).resolves.toBeDefined();
  });

  it('allows published stores without a key', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED', naverPlaceKey: null });
    await expect(
      createStore(OWNER_B, { status: 'PUBLISHED', naverPlaceKey: null }),
    ).resolves.toBeDefined();
  });
});

describe('StoresRepository.publish with a taken place key', () => {
  it('turns the unique violation into PlaceTakenError and leaves the later store a draft', async () => {
    const first = await createStore(OWNER_A);
    const second = await createStore(OWNER_B);
    await repo.publish(first.id, NOW);
    await expect(repo.publish(second.id, NOW)).rejects.toBeInstanceOf(
      PlaceTakenError,
    );
    const after = await prisma.store.findUniqueOrThrow({
      where: { id: second.id },
    });
    expect(after.status).toBe('DRAFT');
    expect(after.publishedAt).toBeNull();
  });

  it('lets only one of two simultaneous publishes win', async () => {
    const a = await createStore(OWNER_A);
    const b = await createStore(OWNER_B);
    const results = await Promise.allSettled([
      repo.publish(a.id, NOW),
      repo.publish(b.id, NOW),
    ]);
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(PlaceTakenError);
    expect(
      await prisma.store.count({
        where: { naverPlaceKey: KEY, status: 'PUBLISHED' },
      }),
    ).toBe(1);
  });

  it('publishes a store without a key even when other stores hold keys', async () => {
    await repo.publish((await createStore(OWNER_A)).id, NOW);
    const plain = await createStore(OWNER_B, { naverPlaceKey: null });
    expect((await repo.publish(plain.id, NOW)).status).toBe('PUBLISHED');
  });
});

describe('StoresRepository.findPublishedByPlaceKey', () => {
  it('returns another owner’s published store', async () => {
    const other = await createStore(OWNER_A, { status: 'PUBLISHED' });
    const found = await repo.findPublishedByPlaceKey(KEY, OWNER_B);
    expect(found?.id).toBe(other.id);
  });

  it('does not return the caller’s own store', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED' });
    expect(await repo.findPublishedByPlaceKey(KEY, OWNER_A)).toBeNull();
  });

  it('does not return a draft store', async () => {
    await createStore(OWNER_A);
    expect(await repo.findPublishedByPlaceKey(KEY, OWNER_B)).toBeNull();
  });

  it('does not return a soft-deleted store', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED', deletedAt: NOW });
    expect(await repo.findPublishedByPlaceKey(KEY, OWNER_B)).toBeNull();
  });

  it('does not return a store with a different key', async () => {
    await createStore(OWNER_A, { status: 'PUBLISHED' });
    expect(
      await repo.findPublishedByPlaceKey('b'.repeat(32), OWNER_B),
    ).toBeNull();
  });
});

describe('StoresRepository.saveNaverDraft', () => {
  const link = {
    kind: 'NAVER_MAP' as const,
    url: 'https://map.naver.com/p/search/성수동2가%20한그릇%20라멘%20성수점',
    summary: '네이버 지도에서 찾음',
  };

  it('creates a draft store with the naver fields and one source link', async () => {
    const saved = await repo.saveNaverDraft(OWNER_A, fieldsWith(), link, NOW);
    expect(saved?.status).toBe('DRAFT');
    expect(saved?.name).toBe('한그릇 라멘 성수점');
    expect(saved?.address).toBe('서울특별시 성동구 아차산로 1 (성수동2가)');
    expect(saved?.latitude).toBeCloseTo(37.54);
    expect(saved?.longitude).toBeCloseTo(127.05);
    expect(saved?.naverPlaceKey).toBe(KEY);
    expect(saved?.naverFilledFields).toEqual([
      'name',
      'category',
      'industry',
      'address',
      'region',
    ]);
    expect(saved?.sourceLinks).toHaveLength(1);
    expect(saved?.sourceLinks[0]).toMatchObject({
      kind: 'NAVER_MAP',
      summary: '네이버 지도에서 찾음',
    });
  });

  it('replaces the previous links with the single naver link', async () => {
    const store = await prisma.store.create({ data: { ownerId: OWNER_A } });
    await prisma.storeSourceLink.createMany({
      data: [
        {
          storeId: store.id,
          kind: 'INSTAGRAM',
          url: 'https://instagram.com/x',
        },
        {
          storeId: store.id,
          kind: 'CATCHTABLE',
          url: 'https://app.catchtable.co.kr/x',
        },
      ],
    });
    const saved = await repo.saveNaverDraft(OWNER_A, fieldsWith(), link, NOW);
    expect(saved?.sourceLinks.map((l) => l.kind)).toEqual(['NAVER_MAP']);
    // 이전 링크는 지운 표시만 남는다.
    expect(
      await prisma.storeSourceLink.count({
        where: { storeId: store.id, deletedAt: NOW },
      }),
    ).toBe(2);
  });

  it('overwrites an earlier draft and keeps one store per owner', async () => {
    await repo.saveNaverDraft(OWNER_A, fieldsWith(), link, NOW);
    const again = await repo.saveNaverDraft(
      OWNER_A,
      fieldsWith({ name: '다른 가게', naverPlaceKey: 'c'.repeat(32) }),
      link,
      NOW,
    );
    expect(again?.name).toBe('다른 가게');
    expect(again?.naverPlaceKey).toBe('c'.repeat(32));
    expect(await prisma.store.count({ where: { ownerId: OWNER_A } })).toBe(1);
  });

  it('returns null and changes nothing when the store is already published', async () => {
    const published = await createStore(OWNER_A, {
      status: 'PUBLISHED',
      naverPlaceKey: null,
    });
    const saved = await repo.saveNaverDraft(
      OWNER_A,
      fieldsWith({ name: '덮어쓰면 안 됨' }),
      link,
      NOW,
    );
    expect(saved).toBeNull();
    const after = await prisma.store.findUniqueOrThrow({
      where: { id: published.id },
    });
    expect(after.name).toBeNull();
    expect(after.naverPlaceKey).toBeNull();
    expect(await prisma.storeSourceLink.count()).toBe(0);
  });

  it('lets the link analysis path clear the naver key, markers, address and coordinates', async () => {
    await repo.saveNaverDraft(OWNER_A, fieldsWith(), link, NOW);
    const replaced = await repo.replaceDraft(
      OWNER_A,
      fieldsWith({
        address: null,
        latitude: null,
        longitude: null,
        naverPlaceKey: null,
        naverFilledFields: [],
      }),
      [
        {
          kind: 'INSTAGRAM',
          url: 'https://www.instagram.com/hangeureut',
          summary: null,
        },
      ],
      NOW,
    );
    expect(replaced?.address).toBeNull();
    expect(replaced?.latitude).toBeNull();
    expect(replaced?.longitude).toBeNull();
    expect(replaced?.naverPlaceKey).toBeNull();
    expect(replaced?.naverFilledFields).toEqual([]);
    const row = await prisma.store.findFirstOrThrow({
      where: { ownerId: OWNER_A },
    });
    expect(row.address).toBeNull();
    expect(row.latitude).toBeNull();
    expect(row.naverPlaceKey).toBeNull();
    expect(row.naverFilledFields).toEqual([]);
  });

  it('lets a manual save clear the naver fields of an earlier naver draft', async () => {
    await repo.saveNaverDraft(OWNER_A, fieldsWith(), link, NOW);
    const manual = await repo.saveManualDraft(
      OWNER_A,
      fieldsWith({
        address: null,
        latitude: null,
        longitude: null,
        naverPlaceKey: null,
        naverFilledFields: [],
      }),
    );
    expect(manual?.address).toBeNull();
    expect(manual?.latitude).toBeNull();
    expect(manual?.naverPlaceKey).toBeNull();
    expect(manual?.naverFilledFields).toEqual([]);
  });
});

describe('StoresRepository.fillEmptyLocation', () => {
  const fill = {
    address: '서울특별시 성동구 성수이로 100 (성수동2가)',
    coordinates: { latitude: 37.5446, longitude: 127.0557 },
    placePhone: '0212345678',
  };

  it('fills address, coordinates and phone when all are empty', async () => {
    const store = await prisma.store.create({ data: { ownerId: OWNER_A } });
    const filled = await repo.fillEmptyLocation(store.id, fill);
    expect(filled).toMatchObject({
      address: fill.address,
      latitude: 37.5446,
      longitude: 127.0557,
      placePhone: '0212345678',
      // 네이버 검색으로 채운 값이 아니므로 키와 표시는 비어 있다.
      naverPlaceKey: null,
      naverFilledFields: [],
    });
  });

  it('never overwrites a column that already has a value', async () => {
    const store = await prisma.store.create({
      data: {
        ownerId: OWNER_A,
        address: '사장님 주소',
        latitude: 37.1,
        longitude: 127.1,
        placePhone: '0298765432',
      },
    });
    const filled = await repo.fillEmptyLocation(store.id, fill);
    expect(filled).toMatchObject({
      address: '사장님 주소',
      latitude: 37.1,
      longitude: 127.1,
      placePhone: '0298765432',
    });
  });

  it('fills each column on its own and keeps a half-filled coordinate pair as it is', async () => {
    const store = await prisma.store.create({
      data: { ownerId: OWNER_A, address: '사장님 주소', latitude: 37.1 },
    });
    const filled = await repo.fillEmptyLocation(store.id, fill);
    expect(filled).toMatchObject({
      address: '사장님 주소',
      latitude: 37.1,
      longitude: null,
      placePhone: '0212345678',
    });
  });
});

import { FakeClock } from '../../../test/support/fake-clock';
import { FakeVisibility } from '../../../test/support/fake-visibility';
import { ApplicationsService } from '../../collab/applications/applications.service';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { PrinciplesService } from '../../accounts/principles/principles.service';
import { StoreCardSource } from '../../accounts/stores/dto/store-card-source';
import { StoreSummaryModel } from '../../accounts/stores/dto/store-public.model';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { DecisionRow, OfferStateRow } from './candidate-rules';
import {
  RecommendationsRepository,
  StoredItem,
} from './recommendations.repository';
import { RecommendationsService } from './recommendations.service';

const CREATOR = '00000000-0000-4000-8000-0000000000c1';

// 손 구현: 저장소는 메모리에 오늘 목록과 결정만 둔다.
class FakeRepository extends RecommendationsRepository {
  readonly lists = new Map<string, StoredItem[]>();
  decisions: DecisionRow[] = [];
  offers: OfferStateRow[] = [];
  liveApplicationStores = new Set<string>();

  constructor() {
    super(null as never);
  }

  findList(userId: string, scope: string, day: string) {
    return Promise.resolve(this.lists.get(`${userId}:${scope}:${day}`) ?? null);
  }

  saveList(userId: string, scope: string, day: string, items: StoredItem[]) {
    const key = `${userId}:${scope}:${day}`;
    const existing = this.lists.get(key);
    if (existing) return Promise.resolve(existing);
    this.lists.set(key, items);
    return Promise.resolve(items);
  }

  listDecisions() {
    return Promise.resolve(this.decisions);
  }

  listOfferStates() {
    return Promise.resolve(this.offers);
  }

  listLiveApplicationStoreIds() {
    return Promise.resolve(this.liveApplicationStores);
  }
}

interface World {
  clock: FakeClock;
  repository: FakeRepository;
  service: RecommendationsService;
  // 공개된 가게(정지된 사장님의 가게는 StoresService가 이미 빼므로 여기서도 넣지 않는다).
  published: StoreCardSource[];
  // 크리에이터에게 하트를 보낸 사장님 사용자 id.
  hearts: Set<string>;
  openCommissioners: Set<string>;
}

let seq = 0;

function addStore(
  world: World,
  over: { sigungu?: string; publishedAt?: Date } = {},
): { id: string; ownerId: string } {
  seq += 1;
  const id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
  const ownerId = `00000000-0000-4000-9000-${String(seq).padStart(12, '0')}`;
  world.published.push({
    ownerId,
    summary: {
      id,
      name: `가게${seq}`,
      industry: 'FOOD_CAFE',
      regionSido: '서울특별시',
      regionSigungu: over.sigungu ?? '종로구',
      defaultTerms: { voucherName: null, fixedCash: 0, perViewCap: null },
    } as unknown as StoreSummaryModel,
    intro: null,
    recruitLine: null,
    publishedAt: over.publishedAt ?? new Date(Date.UTC(2026, 0, 1, 0, 0, seq)),
  });
  return { id, ownerId };
}

function buildWorld(): World {
  const clock = new FakeClock(new Date('2026-12-11T01:00:00.000Z'));
  const repository = new FakeRepository();
  const published: StoreCardSource[] = [];
  const hearts = new Set<string>();
  const openCommissioners = new Set<string>();
  const service = new RecommendationsService(
    { getRole: () => Promise.resolve('CREATOR') } as unknown as UsersService,
    {
      getSummary: () =>
        Promise.resolve({
          userId: CREATOR,
          regionSido: '서울특별시',
          regionSigungu: '마포구',
          nationwide: false,
        }),
    } as unknown as CreatorsService,
    {
      listPublishedCards: () => Promise.resolve(published),
      findPublishedCards: (ids: string[]) =>
        Promise.resolve(published.filter((s) => ids.includes(s.summary.id))),
    } as unknown as StoresService,
    { find: () => Promise.resolve(null) } as unknown as PrinciplesService,
    new FakeVisibility(),
    {
      listOpenCommissionerIds: () => Promise.resolve(openCommissioners),
    } as unknown as CollaborationsRepository,
    {} as unknown as ApplicationsService,
    {
      listOwnersWhoHearted: () => Promise.resolve(hearts),
    } as unknown as DiscoveryService,
    repository,
    clock,
  );
  return { clock, repository, service, published, hearts, openCommissioners };
}

const ids = async (world: World): Promise<string[]> =>
  (await world.service.listCampaigns(CREATOR)).cards.map(
    (card) => (card as { store: { id: string } }).store.id,
  );

describe('RecommendationsService.listCampaigns owner hearts', () => {
  it('lifts a store whose owner hearted me above stores that score higher', async () => {
    const world = buildWorld();
    // 같은 구·군(점수 2)인 가게가 먼저여야 하지만 하트를 받은 가게가 앞선다.
    const near = addStore(world, { sigungu: '마포구' });
    const hearted = addStore(world);
    world.hearts.add(hearted.ownerId);
    expect(await ids(world)).toEqual([hearted.id, near.id]);
  });

  it('keeps the normal order when nobody hearted me', async () => {
    const world = buildWorld();
    const near = addStore(world, { sigungu: '마포구' });
    const far = addStore(world);
    expect(await ids(world)).toEqual([near.id, far.id]);
  });

  it('orders several hearted stores by score and then recency', async () => {
    const world = buildWorld();
    const plain = addStore(world, { sigungu: '마포구' });
    const heartedFar = addStore(world);
    const heartedNear = addStore(world, { sigungu: '마포구' });
    world.hearts.add(heartedFar.ownerId);
    world.hearts.add(heartedNear.ownerId);
    expect(await ids(world)).toEqual([heartedNear.id, heartedFar.id, plain.id]);
  });

  it('does not list a hearted store twice when it also has a lapsed offer', async () => {
    const world = buildWorld();
    const store = addStore(world);
    const other = addStore(world, { sigungu: '마포구' });
    world.hearts.add(store.ownerId);
    // 사장님이 보냈다가 기한이 지난 오퍼: 이것도 앞에 올리는 조건이다.
    world.repository.offers = [
      {
        storeId: store.id,
        initiatedBy: 'STORE',
        status: 'SENT',
        expiresAt: new Date('2026-12-01T00:00:00.000Z'),
        paymentDueAt: null,
        declinedAt: null,
        closedAt: null,
      },
    ];
    expect(await ids(world)).toEqual([store.id, other.id]);
  });

  it('does not lift a store I already passed', async () => {
    const world = buildWorld();
    const near = addStore(world, { sigungu: '마포구' });
    const passed = addStore(world);
    world.hearts.add(passed.ownerId);
    world.repository.decisions = [
      {
        targetId: passed.id,
        decision: 'PASS',
        updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ];
    expect(await ids(world)).toEqual([near.id]);
  });

  it('does not lift a store I already applied to or that has an open collaboration', async () => {
    const world = buildWorld();
    const near = addStore(world, { sigungu: '마포구' });
    const applied = addStore(world);
    const working = addStore(world);
    world.hearts.add(applied.ownerId);
    world.hearts.add(working.ownerId);
    world.repository.liveApplicationStores.add(applied.id);
    world.openCommissioners.add(working.ownerId);
    expect(await ids(world)).toEqual([near.id]);
  });

  it('never shows a hearted store that is not published or whose owner is suspended', async () => {
    const world = buildWorld();
    const near = addStore(world, { sigungu: '마포구' });
    // 비공개이거나 정지된 사장님의 가게는 StoresService가 후보에서 빼므로 하트만 남아 있어도 나오지 않는다.
    world.hearts.add('00000000-0000-4000-9000-0000000000ff');
    expect(await ids(world)).toEqual([near.id]);
  });

  it('keeps ten cards a day and keeps a hearted store inside them when more than ten are near', async () => {
    const world = buildWorld();
    for (let i = 0; i < 12; i += 1) addStore(world, { sigungu: '마포구' });
    const hearted = addStore(world);
    world.hearts.add(hearted.ownerId);
    const list = await ids(world);
    expect(list).toHaveLength(10);
    expect(list[0]).toBe(hearted.id);
  });

  it('does not add anything to the card that tells the creator about the heart', async () => {
    const world = buildWorld();
    const hearted = addStore(world);
    world.hearts.add(hearted.ownerId);
    const res = await world.service.listCampaigns(CREATOR);
    expect(JSON.stringify(res)).not.toMatch(/heart|liked|boost/i);
  });

  it('applies a heart that arrives after today list was saved only from the next day', async () => {
    const world = buildWorld();
    const near = addStore(world, { sigungu: '마포구' });
    const far = addStore(world);
    expect(await ids(world)).toEqual([near.id, far.id]);
    world.hearts.add(far.ownerId);
    // 같은 날: 저장된 목록이 그대로다(하루 고정).
    expect(await ids(world)).toEqual([near.id, far.id]);
    // 한국 시간 자정 뒤: 새 목록에서 하트 받은 가게가 앞이다.
    world.clock.set(new Date('2026-12-11T15:00:01.000Z'));
    expect(await ids(world)).toEqual([far.id, near.id]);
  });
});

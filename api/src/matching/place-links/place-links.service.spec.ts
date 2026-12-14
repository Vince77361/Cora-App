import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { PlaceLinkSource, StorePlaceLink, UserRole } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { UsersService } from '../../accounts/users/users.service';
import { AppError } from '../../core/common/errors/app-error';
import type { PlaceRef } from '../../core/integrations/post-place-ref/post-place-ref.port';
import type { PlaceAnchor } from './place-score';
import { PlaceLinksRepository } from './place-links.repository';
import type { PlaceLinkRow } from './place-links.repository';
import { PlaceLinksService } from './place-links.service';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER_OWNER = '22222222-2222-4222-8222-222222222222';
const STORE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_STORE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NOW = new Date('2026-12-03T03:00:00.000Z');
const POST = 'https://blog.naver.com/someone/223000000001';

const ANCHOR: PlaceAnchor = {
  storeId: STORE,
  name: '하루 카페',
  roadAddress: '서울특별시 성동구 서울숲2길 10',
  latitude: 37.5471,
  longitude: 127.0437,
  phone: '0212345678',
  instagramHandle: 'haru_cafe',
};

function makeRef(over: Partial<PlaceRef> = {}): PlaceRef {
  return {
    source: null,
    externalId: null,
    name: null,
    roadAddress: null,
    latitude: null,
    longitude: null,
    phone: null,
    mentionedHandles: [],
    ...over,
  };
}

// 이름·좌표·도로명이 모두 같아 점수 100, 자동 연결이다.
function autoRef(over: Partial<PlaceRef> = {}): PlaceRef {
  return makeRef({
    name: '하루 카페',
    roadAddress: '서울특별시 성동구 서울숲2길 10',
    latitude: 37.5471,
    longitude: 127.0437,
    ...over,
  });
}

// 이름과 전화만 맞고 위치 근거가 없어 점수 55, 확인 카드다.
function confirmRef(over: Partial<PlaceRef> = {}): PlaceRef {
  return makeRef({ name: '하루 카페', phone: '0212345678', ...over });
}

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현. 부분 유니크는 같은 규칙으로 흉내 낸다(진짜 인덱스는 DB 시험이 확인한다).
class FakePlaceLinksRepository extends PlaceLinksRepository {
  readonly rows: StorePlaceLink[] = [];
  readonly storeNames = new Map<string, string | null>([[STORE, '하루 카페']]);
  sameNameStores: string[] = [];
  readonly sameNameCalls: { storeId: string; prefix: string }[] = [];

  constructor() {
    super(null as never);
  }

  seed(over: Partial<StorePlaceLink>): StorePlaceLink {
    const row: StorePlaceLink = {
      id: randomUUID(),
      storeId: STORE,
      source: 'NAVER_PLACE',
      externalId: '1001',
      method: 'SCORE_AUTO',
      status: 'LINKED',
      score: 100,
      signals: null,
      evidenceUrl: POST,
      confirmedBy: null,
      confirmedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...over,
    };
    this.rows.push(row);
    return row;
  }

  findByKey(storeId: string, source: PlaceLinkSource, externalId: string) {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.storeId === storeId &&
          r.source === source &&
          r.externalId === externalId,
      ) ?? null,
    );
  }

  findLinkedElsewhere(
    source: PlaceLinkSource,
    externalId: string,
    storeId: string,
  ) {
    return Promise.resolve(
      this.rows.some(
        (r) =>
          r.source === source &&
          r.externalId === externalId &&
          r.status === 'LINKED' &&
          r.storeId !== storeId,
      ),
    );
  }

  upsert(row: PlaceLinkRow): Promise<StorePlaceLink | 'LINKED_ELSEWHERE'> {
    if (
      row.status === 'LINKED' &&
      this.rows.some(
        (r) =>
          r.source === row.source &&
          r.externalId === row.externalId &&
          r.status === 'LINKED' &&
          r.storeId !== row.storeId,
      )
    ) {
      return Promise.resolve('LINKED_ELSEWHERE');
    }
    const existing = this.rows.find(
      (r) =>
        r.storeId === row.storeId &&
        r.source === row.source &&
        r.externalId === row.externalId,
    );
    // 진짜 upsert처럼 받은 값으로 덮어쓴다(null 포함).
    if (existing) {
      Object.assign(existing, row, { updatedAt: new Date() });
      return Promise.resolve(existing);
    }
    const created: StorePlaceLink = {
      id: randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...row,
    };
    this.rows.push(created);
    return Promise.resolve(created);
  }

  // 사용자 id로 가게를 찾는다. 다른 광고주(OTHER_OWNER)는 자기 가게(OTHER_STORE)를 가진다.
  findMyStore(ownerId: string) {
    if (ownerId === OWNER)
      return Promise.resolve({ id: STORE, name: '하루 카페' });
    if (ownerId === OTHER_OWNER) {
      return Promise.resolve({ id: OTHER_STORE, name: '다른 가게' });
    }
    return Promise.resolve(null);
  }

  findOwned(id: string, storeId: string) {
    return Promise.resolve(
      this.rows.find((r) => r.id === id && r.storeId === storeId) ?? null,
    );
  }

  findOwnedWithStoreName(id: string, storeId: string) {
    const link = this.rows.find((r) => r.id === id && r.storeId === storeId);
    if (!link) return Promise.resolve(null);
    return Promise.resolve({
      link,
      storeName: this.storeNames.get(storeId) ?? null,
    });
  }

  listPending(storeId: string, limit: number) {
    return Promise.resolve(
      this.rows
        .filter((r) => r.storeId === storeId && r.status === 'PENDING')
        .slice(0, limit),
    );
  }

  findById(id: string) {
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }

  storeExists(storeId: string) {
    return Promise.resolve(this.storeNames.has(storeId));
  }

  linkedNaverPlaceId(storeId: string) {
    const linked = this.rows.filter(
      (r) =>
        r.storeId === storeId &&
        r.source === 'NAVER_PLACE' &&
        r.status === 'LINKED',
    );
    const owner = linked.find((r) => r.method === 'OWNER_LINK');
    return Promise.resolve((owner ?? linked[0])?.externalId ?? null);
  }

  revokeActive(id: string): Promise<boolean> {
    const row = this.rows.find((r) => r.id === id);
    if (!row || (row.status !== 'LINKED' && row.status !== 'PENDING')) {
      return Promise.resolve(false);
    }
    row.status = 'REVOKED';
    return Promise.resolve(true);
  }

  revokeOwnerMapLinks(storeId: string): Promise<void> {
    for (const r of this.rows) {
      if (
        r.storeId === storeId &&
        r.source === 'NAVER_PLACE' &&
        r.method === 'OWNER_LINK' &&
        r.status === 'LINKED'
      ) {
        r.status = 'REVOKED';
      }
    }
    return Promise.resolve();
  }

  revokeAllForStore(storeId: string): Promise<void> {
    for (const r of this.rows) {
      if (
        r.storeId === storeId &&
        (r.status === 'LINKED' || r.status === 'PENDING')
      ) {
        r.status = 'REVOKED';
      }
    }
    return Promise.resolve();
  }

  existsOtherPublishedSameName(storeId: string, prefix: string) {
    this.sameNameCalls.push({ storeId, prefix });
    return Promise.resolve(this.sameNameStores);
  }
}

class FakeUsersService extends UsersService {
  role: UserRole | null = 'STORE';

  constructor() {
    super(null as never);
  }

  getRole(): Promise<UserRole | null> {
    return Promise.resolve(this.role);
  }
}

describe('PlaceLinksService', () => {
  let repo: FakePlaceLinksRepository;
  let users: FakeUsersService;
  let service: PlaceLinksService;

  beforeEach(() => {
    repo = new FakePlaceLinksRepository();
    users = new FakeUsersService();
    service = new PlaceLinksService(repo, users, new FakeClock(NOW));
  });

  const match = (refs: PlaceRef[], postUrl = POST) =>
    service.matchPost({ anchor: ANCHOR, refs, postUrl });

  async function expectAppError(
    promise: Promise<unknown>,
    code: string,
    message?: string,
  ) {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    if (message) expect((error as AppError).message).toBe(message);
  }

  it('auto-links a post whose place id is already linked to the store', async () => {
    const linked = repo.seed({
      externalId: '1001',
      method: 'OWNER_LINK',
      score: null,
    });
    // 이름이 달라 점수로는 거부될 글이어도 ID가 이미 이 가게라면 같은 가게다.
    const result = await match([
      makeRef({
        source: 'NAVER_PLACE',
        externalId: '1001',
        name: '전혀 다른 이름',
      }),
    ]);
    expect(result).toEqual({ result: 'AUTO', linkId: linked.id });
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].method).toBe('OWNER_LINK');
  });

  it('refuses a place id already linked to another store', async () => {
    repo.seed({ storeId: OTHER_STORE, externalId: '2002' });
    const result = await match([
      autoRef({ source: 'NAVER_PLACE', externalId: '2002' }),
    ]);
    expect(result).toEqual({ result: 'NONE', linkId: null });
    expect(repo.rows.filter((r) => r.storeId === STORE)).toHaveLength(0);
  });

  it('saves a first-seen place id after an automatic match and reuses it next time', async () => {
    const first = await match([
      autoRef({ source: 'NAVER_PLACE', externalId: '3003' }),
    ]);
    expect(first.result).toBe('AUTO');
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      storeId: STORE,
      source: 'NAVER_PLACE',
      externalId: '3003',
      method: 'SCORE_AUTO',
      status: 'LINKED',
      score: 100,
      evidenceUrl: POST,
      confirmedBy: null,
      confirmedAt: null,
    });
    expect(repo.rows[0].signals).toMatchObject({
      refName: '하루 카페',
      rulesVersion: 1,
    });
    // 두 번째는 점수 없이 ID만으로 맞고 새 줄이 생기지 않는다.
    const second = await match([
      makeRef({
        source: 'NAVER_PLACE',
        externalId: '3003',
        name: '글쓴이 별명',
      }),
    ]);
    expect(second).toEqual({ result: 'AUTO', linkId: first.linkId });
    expect(repo.rows).toHaveLength(1);
  });

  it('does not ask again about a post the owner rejected or an operator revoked', async () => {
    repo.seed({
      externalId: '4004',
      status: 'REJECTED',
      method: 'CONFIRM_CARD',
    });
    repo.seed({ externalId: '4005', status: 'REVOKED', method: 'OPERATOR' });
    const postRow = repo.seed({
      source: 'POST_URL',
      externalId: POST,
      status: 'REJECTED',
      method: 'CONFIRM_CARD',
    });
    const before = repo.rows.map((r) => ({ ...r }));

    expect(
      await match([confirmRef({ source: 'NAVER_PLACE', externalId: '4004' })]),
    ).toEqual({ result: 'NONE', linkId: null });
    expect(
      await match([autoRef({ source: 'NAVER_PLACE', externalId: '4005' })]),
    ).toEqual({ result: 'NONE', linkId: null });
    // ID가 없는 글도 같은 글 주소의 줄이 거절돼 있으면 다시 묻지 않는다.
    expect(await match([confirmRef()])).toEqual({
      result: 'NONE',
      linkId: null,
    });
    expect(repo.rows).toEqual(before);
    expect(postRow.status).toBe('REJECTED');
  });

  it('does not ask again about a rejected post entered in another url form', async () => {
    const postRow = repo.seed({
      source: 'POST_URL',
      externalId: POST,
      status: 'REJECTED',
      method: 'CONFIRM_CARD',
    });
    const before = repo.rows.map((r) => ({ ...r }));
    // 모바일 주소, 추적용 질의, PostView 꼴은 모두 같은 글이다.
    for (const form of [
      'https://m.blog.naver.com/someone/223000000001',
      `${POST}?from=share`,
      'https://blog.naver.com/PostView.naver?blogId=someone&logNo=223000000001',
    ]) {
      expect(await match([confirmRef()], form)).toEqual({
        result: 'NONE',
        linkId: null,
      });
    }
    expect(repo.rows).toEqual(before);
    expect(postRow.status).toBe('REJECTED');
  });

  it('keeps the entered post url as the evidence while saving the normalized key', async () => {
    const entered = `https://m.blog.naver.com/Someone/223000000001?from=share`;
    const result = await match([confirmRef()], entered);
    expect(result.result).toBe('CONFIRM');
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      source: 'POST_URL',
      externalId: POST,
      evidenceUrl: entered,
    });
  });

  it('makes no decision for a post url it cannot normalize', async () => {
    expect(
      await match(
        [autoRef({ source: 'NAVER_PLACE', externalId: '5401' })],
        'https://example.com/a/1',
      ),
    ).toEqual({ result: 'NONE', linkId: null });
    expect(repo.rows).toEqual([]);
  });

  it('refuses an id card from a post whose post-url row was rejected', async () => {
    repo.seed({
      source: 'POST_URL',
      externalId: POST,
      status: 'REJECTED',
      method: 'CONFIRM_CARD',
    });
    repo.seed({
      source: 'POST_URL',
      externalId: `${POST}2`,
      status: 'REVOKED',
      method: 'OPERATOR',
    });
    const before = repo.rows.map((r) => ({ ...r }));
    // 같은 글이 나중에 지도 카드와 함께 읽혀도 점수 AUTO·확인 카드 모두 만들지 않는다.
    expect(
      await match([autoRef({ source: 'NAVER_PLACE', externalId: '5301' })]),
    ).toEqual({ result: 'NONE', linkId: null });
    expect(
      await match(
        [confirmRef({ source: 'NAVER_PLACE', externalId: '5302' })],
        `${POST}2`,
      ),
    ).toEqual({ result: 'NONE', linkId: null });
    expect(repo.rows).toEqual(before);
  });

  it('still lets a linked post-url row auto-link the post', async () => {
    const linked = repo.seed({
      source: 'POST_URL',
      externalId: POST,
      status: 'LINKED',
    });
    expect(await match([confirmRef()])).toEqual({
      result: 'AUTO',
      linkId: linked.id,
    });
  });

  it('answers 404 when the advertiser has no store', async () => {
    await expectAppError(
      service.listPending('99999999-9999-4999-8999-999999999999'),
      'NOT_FOUND',
      '가게를 먼저 만들어 주세요.',
    );
  });

  it('keeps only the best card of a multi-place post and makes no pending card when one auto-links', async () => {
    const result = await match([
      confirmRef({ source: 'NAVER_PLACE', externalId: '5001' }),
      autoRef({
        source: 'NAVER_PLACE',
        externalId: '5002',
        phone: '0212345678',
      }),
      autoRef({ source: 'NAVER_PLACE', externalId: '5003' }),
    ]);
    expect(result.result).toBe('AUTO');
    // 5002는 점수 100(전화까지 같음)과 5003도 100이라 먼저 나온 카드가 이긴다. 확인 카드 5001은 남기지 않는다.
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      externalId: '5002',
      status: 'LINKED',
    });
    expect(repo.rows.some((r) => r.status === 'PENDING')).toBe(false);
  });

  it('picks the highest-scoring auto card and the highest-scoring confirm card', async () => {
    const withHandle = confirmRef({
      source: 'NAVER_PLACE',
      externalId: '5101',
      mentionedHandles: ['haru_cafe'],
    });
    const plain = confirmRef({ source: 'NAVER_PLACE', externalId: '5102' });
    const confirm = await match([plain, withHandle]);
    expect(confirm.result).toBe('CONFIRM');
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      externalId: '5101',
      status: 'PENDING',
      method: 'CONFIRM_CARD',
      score: 75,
    });

    const lower = autoRef({
      source: 'NAVER_PLACE',
      externalId: '5103',
      roadAddress: null,
      phone: '0212345678',
    });
    const higher = autoRef({ source: 'NAVER_PLACE', externalId: '5104' });
    const auto = await match([lower, higher], `${POST}2`);
    expect(auto.result).toBe('AUTO');
    expect(repo.rows.filter((r) => r.status === 'LINKED')).toHaveLength(1);
    expect(repo.rows.find((r) => r.status === 'LINKED')?.externalId).toBe(
      '5104',
    );
  });

  it('puts an id-based auto link ahead of a higher-scoring score auto card', async () => {
    const linked = repo.seed({ externalId: '5201', method: 'OWNER_LINK' });
    const result = await match([
      autoRef({ source: 'NAVER_PLACE', externalId: '5202' }),
      makeRef({ source: 'NAVER_PLACE', externalId: '5201', name: '다른 이름' }),
    ]);
    expect(result).toEqual({ result: 'AUTO', linkId: linked.id });
    expect(repo.rows).toHaveLength(1);
  });

  it('reuses the pending row and turns it into a link when a later read auto-matches', async () => {
    const pending = await match([
      confirmRef({ source: 'NAVER_PLACE', externalId: '6001' }),
    ]);
    expect(pending.result).toBe('CONFIRM');
    expect(repo.rows).toHaveLength(1);
    const pendingScore = repo.rows[0].score;

    // 같은 글을 다시 읽었더니 점수가 오르면 같은 줄을 고친다. 새 줄은 없다.
    const stillPending = await match([
      confirmRef({
        source: 'NAVER_PLACE',
        externalId: '6001',
        mentionedHandles: ['haru_cafe'],
      }),
    ]);
    expect(stillPending.linkId).toBe(pending.linkId);
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].score).toBeGreaterThan(pendingScore as number);
    expect(repo.rows[0].status).toBe('PENDING');

    const auto = await match([
      autoRef({ source: 'NAVER_PLACE', externalId: '6001' }),
    ]);
    expect(auto).toEqual({ result: 'AUTO', linkId: pending.linkId });
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      status: 'LINKED',
      method: 'SCORE_AUTO',
      score: 100,
      confirmedBy: null,
      confirmedAt: null,
    });
  });

  it('leaves a pending row as it is when a later read no longer matches', async () => {
    const pending = await match([
      confirmRef({ source: 'NAVER_PLACE', externalId: '6101' }),
    ]);
    const before = { ...repo.rows[0] };
    const result = await match([
      makeRef({ source: 'NAVER_PLACE', externalId: '6101', name: '다른 가게' }),
    ]);
    expect(result).toEqual({ result: 'NONE', linkId: null });
    expect(repo.rows[0]).toEqual(before);
    expect(pending.linkId).toBe(before.id);
  });

  it('stores a POST_URL row when the post has no place id', async () => {
    const result = await match([confirmRef()]);
    expect(result.result).toBe('CONFIRM');
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      source: 'POST_URL',
      externalId: POST,
      status: 'PENDING',
      method: 'CONFIRM_CARD',
      evidenceUrl: POST,
    });
    const auto = await service.matchPost({
      anchor: ANCHOR,
      refs: [autoRef()],
      postUrl: `${POST}9`,
    });
    expect(auto.result).toBe('AUTO');
    expect(repo.rows.find((r) => r.externalId === `${POST}9`)).toMatchObject({
      source: 'POST_URL',
      status: 'LINKED',
      method: 'SCORE_AUTO',
    });
  });

  it('treats a same-name published store as a franchise and refuses without a location proof', async () => {
    repo.sameNameStores = ['하루 카페 합정점'];
    // 이름·전화만 맞는 글(점수 55)은 같은 이름의 다른 가게가 있으면 위치 근거 없이 카드도 띄우지 않는다.
    const result = await match([confirmRef()]);
    expect(result).toEqual({ result: 'NONE', linkId: null });
    expect(repo.rows).toHaveLength(0);
  });

  it('looks up same-name stores once per post by the first two letters of the name core', async () => {
    repo.sameNameStores = ['다른 이름'];
    await match([
      confirmRef({ source: 'NAVER_PLACE', externalId: '7001' }),
      confirmRef({ source: 'NAVER_PLACE', externalId: '7002' }),
    ]);
    expect(repo.sameNameCalls).toEqual([{ storeId: STORE, prefix: '하루' }]);
    // 이름 핵심이 다른 이름뿐이면 프랜차이즈가 아니라 카드가 나온다.
    expect(repo.rows.filter((r) => r.status === 'PENDING')).toHaveLength(1);
  });

  it('skips the same-name lookup when the store name has no core', async () => {
    await service.matchPost({
      anchor: { ...ANCHOR, name: '()' },
      refs: [confirmRef({ name: '()' })],
      postUrl: POST,
    });
    expect(repo.sameNameCalls).toHaveLength(0);
  });

  it('revives a rejected naver place row when the owner enters that map link', async () => {
    const rejected = repo.seed({
      externalId: '8001',
      status: 'REJECTED',
      method: 'CONFIRM_CARD',
      score: 60,
      confirmedBy: OWNER,
      confirmedAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    await service.setOwnerMapLink(STORE, OWNER, '8001');
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      id: rejected.id,
      status: 'LINKED',
      method: 'OWNER_LINK',
      score: null,
      confirmedBy: OWNER,
    });
    expect(repo.rows[0].confirmedAt).toEqual(NOW);
  });

  it('revokes the previous owner map link when the owner changes or clears it', async () => {
    expect(await service.setOwnerMapLink(STORE, OWNER, '8101')).toBe('LINKED');
    expect(await service.setOwnerMapLink(STORE, OWNER, '8102')).toBe('LINKED');
    expect(repo.rows.find((r) => r.externalId === '8101')?.status).toBe(
      'REVOKED',
    );
    expect(repo.rows.find((r) => r.externalId === '8102')?.status).toBe(
      'LINKED',
    );
    expect(await service.setOwnerMapLink(STORE, OWNER, null)).toBe('CLEARED');
    expect(repo.rows.find((r) => r.externalId === '8102')?.status).toBe(
      'REVOKED',
    );
    expect(repo.rows).toHaveLength(2);
  });

  it('logs place_link_conflict without the address when the map link belongs to another store', async () => {
    repo.seed({ storeId: OTHER_STORE, externalId: '9001' });
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    try {
      expect(await service.setOwnerMapLink(STORE, OWNER, '9001')).toBe(
        'CONFLICT',
      );
      expect(warn).toHaveBeenCalledWith('place_link_conflict', {
        storeId: STORE,
        source: 'NAVER_PLACE',
      });
    } finally {
      warn.mockRestore();
    }
    expect(repo.rows.filter((r) => r.storeId === STORE)).toHaveLength(0);
    expect(repo.rows[0].status).toBe('LINKED');
  });

  describe('answering a card', () => {
    function pendingRow(over: Partial<StorePlaceLink> = {}) {
      return repo.seed({
        externalId: '9101',
        status: 'PENDING',
        method: 'CONFIRM_CARD',
        score: 55,
        evidenceUrl: POST,
        signals: {
          refName: '하루 카페 본점',
          refAddress: '서울 성동구 어딘가 1',
          distanceM: null,
          name: 'SIMILAR',
          road: 'UNKNOWN',
          phone: 'SAME',
          handle: false,
          franchise: false,
          rulesVersion: 1,
        },
        ...over,
      });
    }

    it('lets only the owning advertiser confirm or reject a pending card', async () => {
      const row = pendingRow();
      await expectAppError(
        service.answer(OTHER_OWNER, row.id, 'confirm'),
        'NOT_FOUND',
      );
      await expectAppError(
        service.answer(OTHER_OWNER, row.id, 'reject'),
        'NOT_FOUND',
      );
      await expectAppError(
        service.answer(OTHER_OWNER, row.id, 'unlink'),
        'NOT_FOUND',
      );
      expect(row.status).toBe('PENDING');

      users.role = 'CREATOR';
      await expectAppError(
        service.answer(OWNER, row.id, 'confirm'),
        'FORBIDDEN',
      );
      await expectAppError(service.listPending(OWNER), 'FORBIDDEN');
      users.role = 'STORE';

      const card = await service.answer(OWNER, row.id, 'confirm');
      expect(card).toEqual({
        id: row.id,
        status: 'LINKED',
        refName: '하루 카페 본점',
        refAddress: '서울 성동구 어딘가 1',
        postUrl: POST,
        storeName: '하루 카페',
      });
      expect(row).toMatchObject({
        status: 'LINKED',
        method: 'CONFIRM_CARD',
        confirmedBy: OWNER,
        score: 55,
        evidenceUrl: POST,
      });
      expect(row.confirmedAt).toEqual(NOW);
    });

    it('rejects a pending card and records who answered', async () => {
      const row = pendingRow();
      const card = await service.answer(OWNER, row.id, 'reject');
      expect(card.status).toBe('REJECTED');
      expect(row).toMatchObject({ status: 'REJECTED', confirmedBy: OWNER });
      expect(row.confirmedAt).toEqual(NOW);
    });

    it('returns 409 for the opposite answer and 200 for the same answer again', async () => {
      const confirmed = pendingRow({ externalId: '9201' });
      await service.answer(OWNER, confirmed.id, 'confirm');
      const again = await service.answer(OWNER, confirmed.id, 'confirm');
      expect(again.status).toBe('LINKED');
      await expectAppError(
        service.answer(OWNER, confirmed.id, 'reject'),
        'CONFLICT',
        '이미 답한 확인이에요.',
      );

      const rejected = pendingRow({ externalId: '9202' });
      await service.answer(OWNER, rejected.id, 'reject');
      expect((await service.answer(OWNER, rejected.id, 'reject')).status).toBe(
        'REJECTED',
      );
      await expectAppError(
        service.answer(OWNER, rejected.id, 'confirm'),
        'CONFLICT',
        '이미 답한 확인이에요.',
      );
    });

    it('turns a confirm into a conflict when another store linked the place meanwhile', async () => {
      const row = pendingRow({ externalId: '9301' });
      repo.seed({ storeId: OTHER_STORE, externalId: '9301' });
      await expectAppError(
        service.answer(OWNER, row.id, 'confirm'),
        'CONFLICT',
        '다른 가게에 이미 연결된 곳이에요.',
      );
      expect(row.status).toBe('PENDING');
      expect(row.confirmedBy).toBeNull();
    });

    it('unlinks an automatic link and refuses to unlink an owner map link', async () => {
      const auto = repo.seed({ externalId: '9401', method: 'SCORE_AUTO' });
      const card = await service.answer(OWNER, auto.id, 'unlink');
      expect(card.status).toBe('REJECTED');
      expect(auto).toMatchObject({ status: 'REJECTED', confirmedBy: OWNER });
      // 자동 경로는 거절된 ID를 다시 붙이지 않는다.
      expect(
        await match([autoRef({ source: 'NAVER_PLACE', externalId: '9401' })]),
      ).toEqual({ result: 'NONE', linkId: null });

      const owner = repo.seed({
        externalId: '9402',
        method: 'OWNER_LINK',
        score: null,
        evidenceUrl: null,
      });
      await expectAppError(
        service.answer(OWNER, owner.id, 'unlink'),
        'CONFLICT',
        '이 연결은 여기서 뗄 수 없어요.',
      );
      const operator = repo.seed({ externalId: '9403', method: 'OPERATOR' });
      await expectAppError(
        service.answer(OWNER, operator.id, 'unlink'),
        'CONFLICT',
        '이 연결은 여기서 뗄 수 없어요.',
      );
      expect(owner.status).toBe('LINKED');
      expect(operator.status).toBe('LINKED');
    });

    it('treats a revoked row as not found', async () => {
      const row = repo.seed({ externalId: '9501', status: 'REVOKED' });
      await expectAppError(
        service.answer(OWNER, row.id, 'confirm'),
        'NOT_FOUND',
      );
    });
  });

  it('lists at most 20 of my pending cards as card models', async () => {
    for (let i = 0; i < 22; i += 1) {
      repo.seed({
        externalId: `pending-${i}`,
        status: 'PENDING',
        method: 'CONFIRM_CARD',
        signals: null,
        evidenceUrl: POST,
      });
    }
    repo.seed({ externalId: 'linked', status: 'LINKED' });
    repo.seed({ storeId: OTHER_STORE, externalId: 'x', status: 'PENDING' });
    const { items } = await service.listPending(OWNER);
    expect(items).toHaveLength(20);
    expect(items[0]).toMatchObject({
      status: 'PENDING',
      refName: null,
      refAddress: null,
      postUrl: POST,
      storeName: '하루 카페',
    });
  });

  it('builds a card for a row of my store and nothing for a revoked or foreign row', async () => {
    const mine = repo.seed({ externalId: 'm1', status: 'PENDING' });
    const revoked = repo.seed({ externalId: 'm2', status: 'REVOKED' });
    const foreign = repo.seed({ storeId: OTHER_STORE, externalId: 'm3' });
    expect((await service.cardOf(STORE, mine.id))?.id).toBe(mine.id);
    expect(await service.cardOf(STORE, revoked.id)).toBeNull();
    expect(await service.cardOf(STORE, foreign.id)).toBeNull();
  });

  it('revokes linked and pending rows when the store is withdrawn', async () => {
    const linked = repo.seed({ externalId: 'w1', status: 'LINKED' });
    const pending = repo.seed({ externalId: 'w2', status: 'PENDING' });
    const rejected = repo.seed({ externalId: 'w3', status: 'REJECTED' });
    const other = repo.seed({ storeId: OTHER_STORE, externalId: 'w4' });
    await service.revokeAllForStore(STORE);
    expect(linked.status).toBe('REVOKED');
    expect(pending.status).toBe('REVOKED');
    expect(rejected.status).toBe('REJECTED');
    expect(other.status).toBe('LINKED');
  });

  it('revokes the rows of the store owned by the withdrawing user and leaves other stores alone', async () => {
    const linked = repo.seed({ externalId: 'd1', status: 'LINKED' });
    const pending = repo.seed({ externalId: 'd2', status: 'PENDING' });
    const other = repo.seed({ storeId: OTHER_STORE, externalId: 'd3' });
    await service.revokeAllForDeletedOwner(OWNER);
    expect(linked.status).toBe('REVOKED');
    expect(pending.status).toBe('REVOKED');
    expect(other.status).toBe('LINKED');
  });

  it('does nothing for a withdrawing user who has no store', async () => {
    const linked = repo.seed({ externalId: 'd4', status: 'LINKED' });
    await service.revokeAllForDeletedOwner(randomUUID());
    expect(linked.status).toBe('LINKED');
  });

  describe('operator commands', () => {
    it('revokes a linked or pending row by id', async () => {
      const linked = repo.seed({ externalId: 'o1', status: 'LINKED' });
      const pending = repo.seed({ externalId: 'o2', status: 'PENDING' });
      await service.revokeByOperator(linked.id);
      await service.revokeByOperator(pending.id);
      expect(linked.status).toBe('REVOKED');
      expect(pending.status).toBe('REVOKED');
    });

    it('refuses to revoke a missing row or one that is already rejected or revoked', async () => {
      const rejected = repo.seed({ externalId: 'o3', status: 'REJECTED' });
      const revoked = repo.seed({ externalId: 'o4', status: 'REVOKED' });
      await expectAppError(
        service.revokeByOperator(randomUUID()),
        'NOT_FOUND',
        '연결을 찾을 수 없어요.',
      );
      await expectAppError(
        service.revokeByOperator(rejected.id),
        'CONFLICT',
        '연결됨·대기 상태인 연결만 해제할 수 있어요.',
      );
      await expectAppError(
        service.revokeByOperator(revoked.id),
        'CONFLICT',
        '연결됨·대기 상태인 연결만 해제할 수 있어요.',
      );
      expect(rejected.status).toBe('REJECTED');
    });

    it('links a place to a store as an operator without a confirming user', async () => {
      await service.linkByOperator(STORE, 'KAKAO_PLACE', 'k-1');
      expect(repo.rows).toHaveLength(1);
      expect(repo.rows[0]).toMatchObject({
        storeId: STORE,
        source: 'KAKAO_PLACE',
        externalId: 'k-1',
        method: 'OPERATOR',
        status: 'LINKED',
        score: null,
        confirmedBy: null,
      });
      expect(repo.rows[0].confirmedAt).toEqual(NOW);
    });

    it('links a post url as the normalized key and refuses one it cannot normalize', async () => {
      await service.linkByOperator(
        STORE,
        'POST_URL',
        'https://m.blog.naver.com/someone/223000000001?from=share',
      );
      expect(repo.rows).toHaveLength(1);
      expect(repo.rows[0]).toMatchObject({
        source: 'POST_URL',
        externalId: POST,
        status: 'LINKED',
      });
      await expectAppError(
        service.linkByOperator(STORE, 'POST_URL', 'https://example.com/a/1'),
        'CONFLICT',
        '게시글 주소를 알아볼 수 없어요. 네이버 블로그나 티스토리 글 주소를 넣어 주세요.',
      );
      expect(repo.rows).toHaveLength(1);
    });

    it('revives a rejected or revoked row when an operator links it again', async () => {
      const rejected = repo.seed({
        externalId: 'o5',
        status: 'REJECTED',
        method: 'CONFIRM_CARD',
        score: 60,
        confirmedBy: OWNER,
      });
      const revoked = repo.seed({
        externalId: 'o6',
        status: 'REVOKED',
        method: 'SCORE_AUTO',
      });
      await service.linkByOperator(STORE, 'NAVER_PLACE', 'o5');
      await service.linkByOperator(STORE, 'NAVER_PLACE', 'o6');
      expect(repo.rows).toHaveLength(2);
      expect(rejected).toMatchObject({
        status: 'LINKED',
        method: 'OPERATOR',
        score: null,
        confirmedBy: null,
      });
      expect(revoked).toMatchObject({ status: 'LINKED', method: 'OPERATOR' });
      expect(revoked.confirmedAt).toEqual(NOW);
    });

    it('refuses to link a place already linked to another store', async () => {
      repo.seed({ storeId: OTHER_STORE, externalId: 'o7' });
      await expectAppError(
        service.linkByOperator(STORE, 'NAVER_PLACE', 'o7'),
        'CONFLICT',
        '다른 가게에 이미 연결된 곳이에요.',
      );
      expect(repo.rows.filter((r) => r.storeId === STORE)).toHaveLength(0);
    });

    it('refuses to link a place to a store that does not exist', async () => {
      await expectAppError(
        service.linkByOperator(randomUUID(), 'NAVER_PLACE', 'o8'),
        'NOT_FOUND',
        '가게를 찾을 수 없어요.',
      );
      expect(repo.rows).toHaveLength(0);
    });
  });
  describe('linkedNaverPlaceId', () => {
    it('returns the linked naver place id of the store', async () => {
      repo.seed({ storeId: STORE, externalId: '1001' });
      expect(await service.linkedNaverPlaceId(STORE)).toBe('1001');
    });

    it('prefers the owner link and ignores pending, revoked and other source rows', async () => {
      repo.seed({ storeId: STORE, externalId: '2002', status: 'PENDING' });
      repo.seed({ storeId: STORE, externalId: '3003', status: 'REVOKED' });
      repo.seed({ storeId: STORE, externalId: 'x', source: 'POST_URL' });
      repo.seed({ storeId: STORE, externalId: '4004', method: 'SCORE_AUTO' });
      repo.seed({ storeId: STORE, externalId: '5005', method: 'OWNER_LINK' });
      expect(await service.linkedNaverPlaceId(STORE)).toBe('5005');
    });

    it('returns null when the store has no linked place', async () => {
      repo.seed({ storeId: OTHER_STORE, externalId: '1001' });
      expect(await service.linkedNaverPlaceId(STORE)).toBeNull();
    });
  });
});

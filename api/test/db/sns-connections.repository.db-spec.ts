import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SnsConnectionData,
  SnsConnectionsRepository,
} from '../../src/matching/sns-metrics/sns-connections.repository';
import { prisma } from './setup-db';

const A = '78787878-7878-4878-8878-787878787871';
const B = '78787878-7878-4878-8878-787878787872';
const NOW = new Date('2026-12-12T05:00:00.000Z');
const LATER = new Date('2026-12-13T05:00:00.000Z');

const repo = new SnsConnectionsRepository(prisma as never);

function instagram(over: Partial<SnsConnectionData> = {}): SnsConnectionData {
  return {
    externalAccountId: 'ig-1',
    handle: 'haru',
    scopes: ['instagram_business_basic', 'instagram_business_manage_insights'],
    accessTokenEnc: 'sealed-access',
    refreshTokenEnc: null,
    accessExpiresAt: new Date('2027-02-10T05:00:00.000Z'),
    refreshExpiresAt: null,
    consentedAt: NOW,
    ...over,
  };
}

// 마이그레이션 파일의 BEGIN/END 사이(옛 연결 행 옮기기)만 cora_test에서 다시 실행한다.
// 표와 인덱스는 migrate deploy가 이미 적용했고, 옮길 옛 행은 시험이 직접 만든다.
function legacyMoveSql(): string[] {
  const dir = join(__dirname, '../../prisma/migrations');
  const folder = readdirSync(dir).find((d) =>
    d.endsWith('_instagram_to_sns_connections'),
  );
  if (!folder) throw new Error('인스타그램 이전 마이그레이션이 없어요.');
  const sql = readFileSync(join(dir, folder, 'migration.sql'), 'utf8');
  const match =
    /-- BEGIN legacy-instagram-move\n([\s\S]*?)-- END legacy-instagram-move/.exec(
      sql,
    );
  if (!match) throw new Error('이전 SQL의 BEGIN/END 묶음을 찾지 못했어요.');
  // 문장마다 따로 보낸다($executeRawUnsafe는 문장 하나만 받는다).
  return match[1]
    .split(/;\s*\n/)
    .map((s) =>
      s
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter((s) => s.length > 0);
}

beforeEach(async () => {
  await prisma.user.createMany({
    data: [
      { id: A, role: 'CREATOR' },
      { id: B, role: 'CREATOR' },
    ],
  });
  await prisma.creatorProfile.create({
    data: {
      userId: A,
      displayName: '하루',
      instagramHandle: 'typed_by_hand',
      nationwide: true,
    },
  });
});

describe('SnsConnectionsRepository instagram mirror', () => {
  it('upsert of INSTAGRAM also upserts instagram_connections and creator_profiles.instagram_handle in one transaction', async () => {
    const saved = await repo.upsert(A, 'INSTAGRAM', instagram(), {
      followers: 1234,
    });
    expect(saved).toMatchObject({ platform: 'INSTAGRAM', status: 'ACTIVE' });

    const mirror = await prisma.instagramConnection.findUniqueOrThrow({
      where: { creatorId: A },
    });
    expect(mirror).toMatchObject({
      handle: 'haru',
      followers: 1234,
      tokenEnc: null,
      deletedAt: null,
    });
    expect(mirror.refreshedAt.toISOString()).toBe(NOW.toISOString());
    const profile = await prisma.creatorProfile.findUniqueOrThrow({
      where: { userId: A },
    });
    expect(profile.instagramHandle).toBe('haru');

    // 다시 연결하면 거울도 같은 줄을 덮어쓴다.
    await repo.upsert(
      A,
      'INSTAGRAM',
      instagram({ handle: 'haru_two', consentedAt: LATER }),
      { followers: 5 },
    );
    const again = await prisma.instagramConnection.findMany({
      where: { creatorId: A },
    });
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ handle: 'haru_two', followers: 5 });
    expect(again[0].refreshedAt.toISOString()).toBe(LATER.toISOString());
  });

  it('does not touch the mirror or the profile for another platform', async () => {
    await repo.upsert(A, 'TIKTOK', instagram({ handle: 'tt_haru' }));
    expect(await prisma.instagramConnection.count()).toBe(0);
    const profile = await prisma.creatorProfile.findUniqueOrThrow({
      where: { userId: A },
    });
    expect(profile.instagramHandle).toBe('typed_by_hand');
  });

  it('revoke, revokeAllForCreator and softDeleteAllForAccount of INSTAGRAM delete the mirror row', async () => {
    const first = await repo.upsert(A, 'INSTAGRAM', instagram(), {
      followers: 1,
    });
    await repo.revoke(first!.id, {
      reason: 'USER_DISCONNECTED',
      deleted: false,
      at: NOW,
    });
    expect(await prisma.instagramConnection.count()).toBe(0);

    await repo.upsert(A, 'INSTAGRAM', instagram(), { followers: 1 });
    await repo.revokeAllForCreator(A, 'USER_DELETED');
    expect(await prisma.instagramConnection.count()).toBe(0);

    await repo.upsert(A, 'INSTAGRAM', instagram(), { followers: 1 });
    await repo.upsert(
      B,
      'INSTAGRAM',
      instagram({ externalAccountId: 'ig-2', handle: 'byul' }),
      { followers: 2 },
    );
    await repo.softDeleteAllForAccount('INSTAGRAM', 'ig-1', NOW);
    const left = await prisma.instagramConnection.findMany();
    expect(left.map((m) => m.creatorId)).toEqual([B]);
    expect(
      await prisma.snsConnection.findFirstOrThrow({
        where: { creatorId: A, platform: 'INSTAGRAM' },
      }),
    ).toMatchObject({ status: 'REVOKED', accessTokenEnc: null });
  });

  it('keeps the mirror of another platform revoke', async () => {
    await repo.upsert(A, 'INSTAGRAM', instagram(), { followers: 1 });
    const tiktok = await repo.upsert(
      A,
      'TIKTOK',
      instagram({ externalAccountId: 'tt-1', handle: 'tt_haru' }),
    );
    await repo.revoke(tiktok!.id, {
      reason: 'USER_DISCONNECTED',
      deleted: false,
      at: NOW,
    });
    expect(await prisma.instagramConnection.count()).toBe(1);
  });

  it('a mirror handle held by another creator rolls back both tables and returns null', async () => {
    // 옮기지 못한 옛 거울이 같은 아이디를 갖고 있다.
    await prisma.instagramConnection.create({
      data: { creatorId: B, handle: 'haru', refreshedAt: NOW },
    });

    expect(
      await repo.upsert(A, 'INSTAGRAM', instagram(), { followers: 1 }),
    ).toBeNull();

    expect(await prisma.snsConnection.count({ where: { creatorId: A } })).toBe(
      0,
    );
    const mirrors = await prisma.instagramConnection.findMany();
    expect(mirrors.map((m) => m.creatorId)).toEqual([B]);
    const profile = await prisma.creatorProfile.findUniqueOrThrow({
      where: { userId: A },
    });
    expect(profile.instagramHandle).toBe('typed_by_hand');
  });
});

describe('instagram_to_sns_connections migration', () => {
  it('migration moves legacy rows to NEEDS_RECONNECT with external id legacy:{handle}', async () => {
    const createdAt = new Date('2026-11-01T00:00:00.000Z');
    await prisma.instagramConnection.createMany({
      data: [
        {
          creatorId: A,
          handle: 'haru',
          followers: 10,
          tokenEnc: 'old-sealed-token',
          refreshedAt: createdAt,
          createdAt,
        },
        {
          creatorId: B,
          handle: 'gone',
          tokenEnc: 'old-sealed-token-2',
          refreshedAt: createdAt,
          deletedAt: NOW,
        },
      ],
    });

    for (const statement of legacyMoveSql()) {
      await prisma.$executeRawUnsafe(statement);
    }

    const moved = await prisma.snsConnection.findMany();
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({
      creatorId: A,
      platform: 'INSTAGRAM',
      externalAccountId: 'legacy:haru',
      handle: 'haru',
      scopes: [],
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      refreshExpiresAt: null,
      status: 'NEEDS_RECONNECT',
      lastErrorCode: 'LEGACY_MIGRATED',
      deletedAt: null,
    });
    expect(moved[0].consentedAt.toISOString()).toBe(createdAt.toISOString());
    // 거울은 남기되 옛 토큰은 지운다.
    const mirrors = await prisma.instagramConnection.findMany({
      orderBy: { handle: 'asc' },
    });
    expect(mirrors.map((m) => [m.handle, m.tokenEnc])).toEqual([
      ['gone', null],
      ['haru', null],
    ]);

    // 다시 돌려도 행이 늘지 않는다((creator_id, platform) 유일과 ON CONFLICT).
    for (const statement of legacyMoveSql()) {
      await prisma.$executeRawUnsafe(statement);
    }
    expect(await prisma.snsConnection.count()).toBe(1);
  });
});

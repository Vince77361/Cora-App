import { Prisma } from '@prisma/client';
import {
  SnsConnectionData,
  SnsConnectionsRepository,
} from '../../src/matching/sns-metrics/sns-connections.repository';
import { prisma } from './setup-db';

const A = '77777777-7777-4777-8777-777777777771';
const B = '77777777-7777-4777-8777-777777777772';
const STORE_OWNER = '77777777-7777-4777-8777-777777777773';
const NOW = new Date('2026-11-23T05:00:00.000Z');

const repo = new SnsConnectionsRepository(prisma as never);

function data(over: Partial<SnsConnectionData> = {}): SnsConnectionData {
  return {
    externalAccountId: 'tt-1',
    handle: 'haru',
    scopes: ['user.info.basic', 'video.list'],
    accessTokenEnc: 'sealed-access',
    refreshTokenEnc: 'sealed-refresh',
    accessExpiresAt: new Date('2026-11-24T05:00:00.000Z'),
    refreshExpiresAt: new Date('2027-11-23T05:00:00.000Z'),
    consentedAt: NOW,
    ...over,
  };
}

// 실패한 호출이 던진 오류를 돌려준다. P2002의 meta 모양을 단정에 그대로 찍기 위해 쓴다.
async function caught(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to fail');
}

beforeEach(async () => {
  // 각 테스트 전에 setup-db가 모든 테이블을 비우므로 기준 데이터를 여기서 다시 만든다.
  await prisma.user.createMany({
    data: [
      { id: A, role: 'CREATOR' },
      { id: B, role: 'CREATOR' },
      { id: STORE_OWNER, role: 'STORE' },
    ],
  });
});

describe('sns_connections', () => {
  it('saves a connection and round-trips the scopes array and sealed tokens', async () => {
    const saved = await repo.upsert(A, 'TIKTOK', data());
    expect(saved).toMatchObject({
      creatorId: A,
      platform: 'TIKTOK',
      externalAccountId: 'tt-1',
      handle: 'haru',
      scopes: ['user.info.basic', 'video.list'],
      accessTokenEnc: 'sealed-access',
      refreshTokenEnc: 'sealed-refresh',
      status: 'ACTIVE',
      lastReadAt: null,
      lastErrorCode: null,
      deletedAt: null,
    });
    expect(saved?.consentedAt.toISOString()).toBe(NOW.toISOString());
    expect(saved?.accessExpiresAt?.toISOString()).toBe(
      '2026-11-24T05:00:00.000Z',
    );
  });

  it('keeps one row per creator and platform and overwrites it on reconnect', async () => {
    const first = await repo.upsert(A, 'TIKTOK', data());
    const second = await repo.upsert(
      A,
      'TIKTOK',
      data({ externalAccountId: 'tt-2', handle: 'haru_two', scopes: [] }),
    );
    expect(second?.id).toBe(first?.id);
    expect(second).toMatchObject({
      externalAccountId: 'tt-2',
      handle: 'haru_two',
      scopes: [],
    });
    expect(await prisma.snsConnection.count()).toBe(1);
  });

  it('lets the same creator connect a different platform as a separate row', async () => {
    await repo.upsert(A, 'TIKTOK', data());
    await repo.upsert(A, 'THREADS', data({ externalAccountId: 'th-1' }));
    expect(await prisma.snsConnection.count()).toBe(2);
  });

  it('returns null when another creator already owns the platform account', async () => {
    expect(await repo.upsert(A, 'TIKTOK', data())).not.toBeNull();
    expect(await repo.upsert(B, 'TIKTOK', data())).toBeNull();
    expect(await prisma.snsConnection.count()).toBe(1);
    expect(await repo.findActive(B, 'TIKTOK')).toBeNull();
  });

  it('allows the same external account id on different platforms', async () => {
    await repo.upsert(A, 'TIKTOK', data({ externalAccountId: 'same' }));
    expect(
      await repo.upsert(B, 'THREADS', data({ externalAccountId: 'same' })),
    ).not.toBeNull();
  });

  it('lets another creator connect an account whose earlier connection was revoked', async () => {
    const first = await repo.upsert(A, 'TIKTOK', data());
    await repo.markStatus(first!.id, 'REVOKED');
    const second = await repo.upsert(B, 'TIKTOK', data());
    expect(second).toMatchObject({ creatorId: B, externalAccountId: 'tt-1' });
    expect(await prisma.snsConnection.count()).toBe(2);
  });

  it('still rejects two live connections to the same account', async () => {
    await prisma.snsConnection.create({
      data: {
        creatorId: A,
        platform: 'TIKTOK',
        externalAccountId: 'tt-1',
        handle: 'haru',
        consentedAt: NOW,
      },
    });
    const error = await caught(() =>
      prisma.snsConnection.create({
        data: {
          creatorId: B,
          platform: 'TIKTOK',
          externalAccountId: 'tt-1',
          handle: 'haru',
          consentedAt: NOW,
        },
      }),
    );
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    const known = error as Prisma.PrismaClientKnownRequestError;
    expect(known.code).toBe('P2002');
    // Task 3의 isAccountTaken이 알아볼 모양을 고정한다. 부분 인덱스라도 Postgres 오류의 열 정보로 meta.target은 인덱스 이름이 아니라 열 이름 배열이다.
    expect(known.meta).toEqual({
      modelName: 'SnsConnection',
      target: ['platform', 'external_account_id'],
    });
  });

  it('lets only one of two concurrent connects of the same account win', async () => {
    const results = await Promise.all([
      repo.upsert(A, 'TIKTOK', data()),
      repo.upsert(B, 'TIKTOK', data()),
    ]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    expect(await prisma.snsConnection.count()).toBe(1);
  });

  it('finds the account by platform and external account id', async () => {
    await repo.upsert(A, 'TIKTOK', data());
    expect((await repo.findLiveByAccount('TIKTOK', 'tt-1'))?.creatorId).toBe(A);
    expect(await repo.findLiveByAccount('THREADS', 'tt-1')).toBeNull();
    expect(await repo.findLiveByAccount('TIKTOK', 'nope')).toBeNull();
  });

  describe('findActive', () => {
    it('returns the active connection in the reader shape without the refresh token', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      const found = await repo.findActive(A, 'TIKTOK');
      expect(found).toEqual({
        id: saved?.id,
        creatorId: A,
        platform: 'TIKTOK',
        externalAccountId: 'tt-1',
        handle: 'haru',
        accessTokenEnc: 'sealed-access',
        accessExpiresAt: new Date('2026-11-24T05:00:00.000Z'),
      });
      expect(found).not.toHaveProperty('refreshTokenEnc');
    });

    it('does not return NEEDS_RECONNECT or REVOKED connections', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      await repo.markStatus(saved!.id, 'NEEDS_RECONNECT', 'TOKEN_EXPIRED');
      expect(await repo.findActive(A, 'TIKTOK')).toBeNull();
      await repo.markStatus(saved!.id, 'REVOKED');
      expect(await repo.findActive(A, 'TIKTOK')).toBeNull();
    });

    it('does not return a soft-deleted connection', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      await prisma.snsConnection.update({
        where: { id: saved!.id },
        data: { deletedAt: NOW },
      });
      expect(await repo.findActive(A, 'TIKTOK')).toBeNull();
    });

    it('does not return another platform or another creator', async () => {
      await repo.upsert(A, 'TIKTOK', data());
      expect(await repo.findActive(A, 'THREADS')).toBeNull();
      expect(await repo.findActive(B, 'TIKTOK')).toBeNull();
    });
  });

  describe('status transitions', () => {
    it('records the status and the error code, and clears the code when none is given', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      await repo.markStatus(saved!.id, 'NEEDS_RECONNECT', 'TOKEN_EXPIRED');
      expect(
        await prisma.snsConnection.findUniqueOrThrow({
          where: { id: saved!.id },
        }),
      ).toMatchObject({
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'TOKEN_EXPIRED',
      });
      await repo.markStatus(saved!.id, 'ACTIVE');
      expect(
        await prisma.snsConnection.findUniqueOrThrow({
          where: { id: saved!.id },
        }),
      ).toMatchObject({ status: 'ACTIVE', lastErrorCode: null });
    });

    it('brings a NEEDS_RECONNECT connection back to ACTIVE when the creator reconnects', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      await repo.markStatus(saved!.id, 'NEEDS_RECONNECT', 'TOKEN_EXPIRED');
      await repo.upsert(A, 'TIKTOK', data({ accessTokenEnc: 'sealed-new' }));
      expect(await repo.findActive(A, 'TIKTOK')).toMatchObject({
        accessTokenEnc: 'sealed-new',
      });
      expect(
        (
          await prisma.snsConnection.findUniqueOrThrow({
            where: { id: saved!.id },
          })
        ).lastErrorCode,
      ).toBeNull();
    });

    it('saveRefreshed brings a NEEDS_RECONNECT row back to ACTIVE when the expected tokens still match', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      // 진 쪽이 이긴 쪽의 저장보다 먼저 재연결 필요로 찍은 상태.
      await repo.markStatus(saved!.id, 'NEEDS_RECONNECT', 'TOKEN_EXPIRED');
      const next = {
        accessTokenEnc: 'sealed-access-2',
        refreshTokenEnc: 'sealed-refresh-2',
        accessExpiresAt: new Date('2026-11-25T05:00:00.000Z'),
        refreshExpiresAt: new Date('2027-11-24T05:00:00.000Z'),
      };
      // 기대 토큰이 다르면(그사이 다른 작업이 바꿨다면) 되살리지 않는다.
      expect(
        await repo.saveRefreshed(
          saved!.id,
          { accessTokenEnc: 'other', refreshTokenEnc: 'sealed-refresh' },
          next,
        ),
      ).toBe(false);
      expect(
        (
          await prisma.snsConnection.findUniqueOrThrow({
            where: { id: saved!.id },
          })
        ).status,
      ).toBe('NEEDS_RECONNECT');

      expect(
        await repo.saveRefreshed(
          saved!.id,
          {
            accessTokenEnc: 'sealed-access',
            refreshTokenEnc: 'sealed-refresh',
          },
          next,
        ),
      ).toBe(true);
      expect(
        await prisma.snsConnection.findUniqueOrThrow({
          where: { id: saved!.id },
        }),
      ).toMatchObject({
        status: 'ACTIVE',
        lastErrorCode: null,
        accessTokenEnc: 'sealed-access-2',
        refreshTokenEnc: 'sealed-refresh-2',
      });
    });

    it('markNeedsReconnectIfUnchanged marks only an ACTIVE row whose tokens still match', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      const same = {
        accessTokenEnc: 'sealed-access',
        refreshTokenEnc: 'sealed-refresh',
      };
      expect(
        await repo.markNeedsReconnectIfUnchanged(saved!.id, {
          ...same,
          accessTokenEnc: 'changed',
        }),
      ).toBe(false);
      expect(await repo.findActive(A, 'TIKTOK')).not.toBeNull();
      expect(await repo.markNeedsReconnectIfUnchanged(saved!.id, same)).toBe(
        true,
      );
      expect(
        await prisma.snsConnection.findUniqueOrThrow({
          where: { id: saved!.id },
        }),
      ).toMatchObject({
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'TOKEN_EXPIRED',
      });
      // 이미 표시된 행은 다시 건드리지 않는다.
      expect(await repo.markNeedsReconnectIfUnchanged(saved!.id, same)).toBe(
        false,
      );
    });

    it('records the time of the last read from the argument', async () => {
      const saved = await repo.upsert(A, 'TIKTOK', data());
      await repo.recordRead(saved!.id, NOW);
      const row = await prisma.snsConnection.findUniqueOrThrow({
        where: { id: saved!.id },
      });
      expect(row.lastReadAt?.toISOString()).toBe(NOW.toISOString());
    });
  });
});

describe('sns_data_deletion_requests', () => {
  it('keeps the confirmation code unique and the completion time empty until completed', async () => {
    const row = await prisma.snsDataDeletionRequest.create({
      data: {
        platform: 'INSTAGRAM',
        externalAccountId: 'ig-1',
        confirmationCode: 'code-1',
      },
    });
    expect(row).toMatchObject({ completedAt: null, deletedAt: null });
    const error = await caught(() =>
      prisma.snsDataDeletionRequest.create({
        data: {
          platform: 'THREADS',
          externalAccountId: 'th-1',
          confirmationCode: 'code-1',
        },
      }),
    );
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((error as Prisma.PrismaClientKnownRequestError).code).toBe('P2002');
  });
});

describe('collaborations.platform and post_key', () => {
  function collaboration(
    over: { platform?: 'TIKTOK' | 'INSTAGRAM'; postKey?: string } = {},
  ) {
    return prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'COUNTING',
        commissionerId: STORE_OWNER,
        creatorId: A,
        terms: { format: 'SHORTS' },
        settlementMethod: 'PER_VIEW',
        ...over,
      },
    });
  }

  it('records the platform and post key on a collaboration', async () => {
    const row = await collaboration({ platform: 'TIKTOK', postKey: '7301' });
    expect(row).toMatchObject({ platform: 'TIKTOK', postKey: '7301' });
  });

  it('reads old rows that have neither as null', async () => {
    const row = await collaboration();
    expect(row).toMatchObject({ platform: null, postKey: null });
    expect(
      await prisma.collaboration.findUniqueOrThrow({ where: { id: row.id } }),
    ).toMatchObject({ platform: null, postKey: null });
  });

  it('rejects a second collaboration with the same TikTok post key', async () => {
    await collaboration({ platform: 'TIKTOK', postKey: '7301' });
    const error = await caught(() =>
      collaboration({ platform: 'TIKTOK', postKey: '7301' }),
    );
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    const known = error as Prisma.PrismaClientKnownRequestError;
    expect(known.code).toBe('P2002');
    // 재사용 금지 인덱스도 같다: meta.target은 열 이름 배열이다.
    expect(known.meta).toEqual({
      modelName: 'Collaboration',
      target: ['platform', 'post_key'],
    });
  });

  it('the widened partial unique index rejects a second INSTAGRAM collaboration with the same post_key', async () => {
    await collaboration({ platform: 'INSTAGRAM', postKey: 'ABC123' });
    const error = await caught(() =>
      collaboration({ platform: 'INSTAGRAM', postKey: 'ABC123' }),
    );
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    const known = error as Prisma.PrismaClientKnownRequestError;
    expect(known.code).toBe('P2002');
    expect(known.meta).toEqual({
      modelName: 'Collaboration',
      target: ['platform', 'post_key'],
    });
  });

  it('does not count a soft-deleted collaboration against the TikTok post key', async () => {
    const first = await collaboration({ platform: 'TIKTOK', postKey: '7302' });
    await prisma.collaboration.update({
      where: { id: first.id },
      data: { deletedAt: NOW },
    });
    await expect(
      collaboration({ platform: 'TIKTOK', postKey: '7302' }),
    ).resolves.toBeDefined();
  });

  it('has a plain index on (platform, post_key)', async () => {
    const rows = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes
      WHERE schemaname = current_schema()
        AND indexname = 'collaborations_platform_post_key_idx'`;
    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).not.toMatch(/UNIQUE/i);
    expect(rows[0].indexdef).toContain('(platform, post_key)');
  });
});

describe('view_snapshots.metrics', () => {
  async function snapshot(metrics?: object | null, dayIndex = 1) {
    const collab = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'COUNTING',
        commissionerId: STORE_OWNER,
        creatorId: A,
        terms: { format: 'SHORTS' },
        settlementMethod: 'PER_VIEW',
      },
    });
    return prisma.viewSnapshot.create({
      data: {
        collaborationId: collab.id,
        takenAt: NOW,
        views: 120,
        dayIndex,
        ...(metrics === undefined
          ? {}
          : { metrics: metrics === null ? undefined : metrics }),
      },
    });
  }

  it('round-trips a metrics JSON object', async () => {
    const metrics = {
      platform: 'TIKTOK',
      views: 120,
      likes: 8,
      nested: { flags: ['OUTLIER'], usualViews: 90 },
    };
    const row = await snapshot(metrics);
    const read = await prisma.viewSnapshot.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(read.metrics).toEqual(metrics);
  });

  it('reads a snapshot saved without metrics as null', async () => {
    const row = await snapshot();
    const read = await prisma.viewSnapshot.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(read.views).toBe(120);
    expect(read.metrics).toBeNull();
  });
});

describe('schema guards of the sns migration', () => {
  it('enables row level security without policies on both new tables', async () => {
    const rls = await prisma.$queryRaw<{ relname: string; on: boolean }[]>`
      SELECT c.relname AS relname, c.relrowsecurity AS "on" FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema()
        AND c.relname IN ('sns_connections', 'sns_data_deletion_requests')
      ORDER BY c.relname`;
    expect(rls).toEqual([
      { relname: 'sns_connections', on: true },
      { relname: 'sns_data_deletion_requests', on: true },
    ]);
    const policies = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_policies
      WHERE schemaname = current_schema()
        AND tablename IN ('sns_connections', 'sns_data_deletion_requests')`;
    expect(Number(policies[0].n)).toBe(0);
  });

  async function enumLabels(typeName: string): Promise<string[]> {
    const rows = await prisma.$queryRaw<{ label: string }[]>`
      SELECT e.enumlabel AS label FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = current_schema() AND t.typname = ${typeName}
      ORDER BY e.enumsortorder`;
    return rows.map((r) => r.label);
  }

  it('stores the new content formats', async () => {
    expect(await enumLabels('content_format')).toEqual([
      'SHORTS',
      'REELS',
      'CARD_NEWS',
      'BLOG',
      'TIKTOK_VIDEO',
      'THREADS_POST',
    ]);
  });

  it('creates the new enums with the values and order of the TS union', async () => {
    expect(await enumLabels('sns_platform')).toEqual([
      'INSTAGRAM',
      'NAVER_BLOG',
      'TIKTOK',
      'THREADS',
      'YOUTUBE',
      'TISTORY',
    ]);
    expect(await enumLabels('sns_connection_status')).toEqual([
      'ACTIVE',
      'NEEDS_RECONNECT',
      'REVOKED',
    ]);
  });

  // 이 인덱스들은 Prisma 스키마 밖에 있어, 마이그레이션을 손으로 쓰거나 migrate dev가 만든 DROP이 섞이면 사라진다.
  it('keeps the partial unique indexes that live outside the Prisma schema', async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = current_schema()
        AND indexname IN (
          'applications_live_store_creator_key',
          'collaborations_sns_post_key',
          'offers_open_store_creator_key',
          'sns_connections_live_account_key',
          'stores_naver_place_key_published_key')
      ORDER BY indexname`;
    expect(rows.map((r) => r.indexname)).toEqual([
      'applications_live_store_creator_key',
      'collaborations_sns_post_key',
      'offers_open_store_creator_key',
      'sns_connections_live_account_key',
      'stores_naver_place_key_published_key',
    ]);
  });
});

import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SnsConnectionsReader } from './sns-connections.reader';
import {
  SnsConnectionData,
  SnsConnectionsRepository,
} from './sns-connections.repository';

interface Call {
  method: string;
  args: Record<string, unknown>;
}

// Prisma 클라이언트를 손으로 쓴 가짜로 바꾼다: 어떤 where·data로 불렀는지만 기록하고, 돌려줄 값과 던질 오류를 시험이 정한다.
class FakeSnsConnectionDelegate {
  calls: Call[] = [];
  findFirstResult: unknown = null;
  findManyResult: unknown[] = [];
  updateManyCount = 1;
  upsertError: Error | null = null;

  findFirst(args: Record<string, unknown>) {
    this.calls.push({ method: 'findFirst', args });
    return Promise.resolve(this.findFirstResult);
  }

  findMany(args: Record<string, unknown>) {
    this.calls.push({ method: 'findMany', args });
    return Promise.resolve(this.findManyResult);
  }

  updateMany(args: Record<string, unknown>) {
    this.calls.push({ method: 'updateMany', args });
    return Promise.resolve({ count: this.updateManyCount });
  }

  upsert(args: Record<string, unknown>) {
    this.calls.push({ method: 'upsert', args });
    if (this.upsertError) return Promise.reject(this.upsertError);
    return Promise.resolve({ id: 'row-1' });
  }

  updateResult: Record<string, unknown> = {
    id: 'row-1',
    creatorId: 'creator-1',
    platform: 'TIKTOK',
  };

  update(args: Record<string, unknown>) {
    this.calls.push({ method: 'update', args });
    return Promise.resolve(this.updateResult);
  }
}

// 인스타그램 거울 표의 가짜. 지운 조건만 기록한다.
class FakeMirrorDelegate {
  calls: Call[] = [];

  deleteMany(args: Record<string, unknown>) {
    this.calls.push({ method: 'deleteMany', args });
    return Promise.resolve({ count: 1 });
  }
}

class FakeDeletionDelegate {
  calls: Call[] = [];
  findFirstResult: unknown = null;

  create(args: Record<string, unknown>) {
    this.calls.push({ method: 'create', args });
    return Promise.resolve({ id: 'del-1' });
  }

  findFirst(args: Record<string, unknown>) {
    this.calls.push({ method: 'findFirst', args });
    return Promise.resolve(this.findFirstResult);
  }
}

function setup() {
  const delegate = new FakeSnsConnectionDelegate();
  const deletions = new FakeDeletionDelegate();
  const mirror = new FakeMirrorDelegate();
  const client: Record<string, unknown> = {
    snsConnection: delegate,
    snsDataDeletionRequest: deletions,
    instagramConnection: mirror,
  };
  // 트랜잭션은 같은 가짜를 tx로 넘겨 그대로 돈다(되돌리기는 db 시험이 본다).
  client.$transaction = (run: (tx: unknown) => Promise<unknown>) => run(client);
  const prisma = client as unknown as PrismaService;
  return {
    repo: new SnsConnectionsRepository(prisma),
    delegate,
    deletions,
    mirror,
  };
}

const NOW = new Date('2026-11-23T05:00:00.000Z');
const DATA: SnsConnectionData = {
  externalAccountId: 'tt-1',
  handle: 'haru',
  scopes: ['video.list'],
  accessTokenEnc: 'sealed-a',
  refreshTokenEnc: 'sealed-r',
  accessExpiresAt: new Date('2026-11-24T05:00:00.000Z'),
  refreshExpiresAt: new Date('2027-11-23T05:00:00.000Z'),
  consentedAt: NOW,
};

function knownError(code: string, target: unknown) {
  return new Prisma.PrismaClientKnownRequestError('conflict', {
    code,
    clientVersion: 'test',
    meta: { target },
  });
}

describe('SnsConnectionsRepository', () => {
  it('is the SnsConnectionsReader implementation', () => {
    const { repo } = setup();
    expect(repo).toBeInstanceOf(SnsConnectionsReader);
  });

  describe('findActive', () => {
    it('asks only for active, non-deleted rows of the creator and platform', async () => {
      const { repo, delegate } = setup();
      await repo.findActive('creator-1', 'TIKTOK');
      expect(delegate.calls).toHaveLength(1);
      expect(delegate.calls[0].method).toBe('findFirst');
      expect(delegate.calls[0].args.where).toEqual({
        creatorId: 'creator-1',
        platform: 'TIKTOK',
        status: 'ACTIVE',
        deletedAt: null,
      });
    });

    it('returns null when no row matches', async () => {
      const { repo } = setup();
      expect(await repo.findActive('creator-1', 'TIKTOK')).toBeNull();
    });

    it('returns the ActiveSnsConnection shape and never selects the refresh token', async () => {
      const { repo, delegate } = setup();
      const row = {
        id: 'c-1',
        creatorId: 'creator-1',
        externalAccountId: 'tt-1',
        handle: 'haru',
        accessTokenEnc: 'sealed-a',
        accessExpiresAt: NOW,
      };
      delegate.findFirstResult = row;
      expect(await repo.findActive('creator-1', 'TIKTOK')).toEqual({
        ...row,
        platform: 'TIKTOK',
      });
      const select = delegate.calls[0].args.select as Record<string, boolean>;
      expect(select).toBeDefined();
      expect(Object.keys(select)).not.toContain('refreshTokenEnc');
      expect(select.accessTokenEnc).toBe(true);
    });
  });

  describe('findLiveByAccount', () => {
    it('looks up by platform and external account, ignoring deleted and revoked rows', async () => {
      const { repo, delegate } = setup();
      await repo.findLiveByAccount('THREADS', 'th-9');
      expect(delegate.calls[0].args.where).toEqual({
        platform: 'THREADS',
        externalAccountId: 'th-9',
        deletedAt: null,
        status: { not: 'REVOKED' },
      });
    });

    it('selects only id, owner and status, never a token column', async () => {
      const { repo, delegate } = setup();
      await repo.findLiveByAccount('THREADS', 'th-9');
      expect(delegate.calls[0].args.select).toEqual({
        id: true,
        creatorId: true,
        status: true,
      });
    });
  });

  describe('live reads', () => {
    const row = {
      id: 'c-1',
      creatorId: 'creator-1',
      platform: 'TIKTOK',
      externalAccountId: 'tt-1',
      handle: 'haru',
      status: 'ACTIVE',
      accessTokenEnc: 'sealed-a',
      refreshTokenEnc: 'sealed-r',
      accessExpiresAt: NOW,
      refreshExpiresAt: NOW,
      consentedAt: NOW,
    };
    const LIVE_WHERE = {
      deletedAt: null,
      status: { not: 'REVOKED' },
      platform: { in: ['INSTAGRAM', 'TIKTOK', 'THREADS'] },
    };

    it('findLive excludes revoked and deleted rows and keeps NEEDS_RECONNECT', async () => {
      const { repo, delegate } = setup();
      delegate.findFirstResult = { ...row, status: 'NEEDS_RECONNECT' };
      const found = await repo.findLive('creator-1', 'TIKTOK');
      expect(delegate.calls[0].args.where).toEqual({
        ...LIVE_WHERE,
        creatorId: 'creator-1',
        platform: 'TIKTOK',
      });
      expect(found).toEqual({ ...row, status: 'NEEDS_RECONNECT' });
    });

    it('findLiveById and listLive use the same live filter', async () => {
      const { repo, delegate } = setup();
      expect(await repo.findLiveById('c-1')).toBeNull();
      delegate.findManyResult = [row];
      expect(await repo.listLive('creator-1')).toEqual([row]);
      expect(delegate.calls[0].args.where).toEqual({
        ...LIVE_WHERE,
        id: 'c-1',
      });
      expect(delegate.calls[1].args.where).toEqual({
        ...LIVE_WHERE,
        creatorId: 'creator-1',
      });
    });
  });

  describe('revoke', () => {
    it('clears tokens, expiries and scopes and marks REVOKED without deleting', async () => {
      const { repo, delegate } = setup();
      await repo.revoke('c-1', {
        reason: 'USER_DISCONNECTED',
        deleted: false,
        at: NOW,
      });
      expect(delegate.calls[0].args).toEqual({
        where: { id: 'c-1' },
        select: { creatorId: true, platform: true },
        data: {
          accessTokenEnc: null,
          refreshTokenEnc: null,
          accessExpiresAt: null,
          refreshExpiresAt: null,
          scopes: [],
          status: 'REVOKED',
          lastErrorCode: 'USER_DISCONNECTED',
        },
      });
    });

    it('also marks the row deleted at the given time when asked', async () => {
      const { repo, delegate } = setup();
      await repo.revoke('c-1', {
        reason: 'DATA_DELETION',
        deleted: true,
        at: NOW,
      });
      expect(
        (delegate.calls[0].args.data as Record<string, unknown>).deletedAt,
      ).toBe(NOW);
    });

    it('deletes the instagram mirror of the creator only for an instagram row', async () => {
      const { repo, delegate, mirror } = setup();
      await repo.revoke('c-1', {
        reason: 'USER_DISCONNECTED',
        deleted: false,
        at: NOW,
      });
      expect(mirror.calls).toEqual([]);
      delegate.updateResult = {
        id: 'c-2',
        creatorId: 'creator-2',
        platform: 'INSTAGRAM',
      };
      await repo.revoke('c-2', {
        reason: 'PLATFORM_DEAUTHORIZED',
        deleted: false,
        at: NOW,
      });
      expect(mirror.calls).toEqual([
        {
          method: 'deleteMany',
          args: { where: { creatorId: { in: ['creator-2'] } } },
        },
      ]);
    });
  });

  describe('softDeleteAllForAccount', () => {
    it('deletes every not-yet-deleted row of the account, revoked ones included, and clears tokens', async () => {
      const { repo, delegate } = setup();
      await repo.softDeleteAllForAccount('THREADS', 'th-1', NOW);
      expect(delegate.calls[0].method).toBe('updateMany');
      // status로 거르지 않는다: REVOKED 행도 계정 아이디와 핸들을 갖고 있어 함께 지워야 한다.
      expect(delegate.calls[0].args).toEqual({
        where: {
          platform: 'THREADS',
          externalAccountId: 'th-1',
          deletedAt: null,
        },
        data: {
          accessTokenEnc: null,
          refreshTokenEnc: null,
          accessExpiresAt: null,
          refreshExpiresAt: null,
          scopes: [],
          status: 'REVOKED',
          lastErrorCode: 'DATA_DELETION',
          deletedAt: NOW,
        },
      });
    });
  });

  describe('saveRefreshed', () => {
    const next = {
      accessTokenEnc: 'new-a',
      refreshTokenEnc: 'new-r',
      accessExpiresAt: NOW,
      refreshExpiresAt: null,
    };

    it('saves only while both stored tokens still equal what was read, and reports one row as success', async () => {
      const { repo, delegate } = setup();
      const ok = await repo.saveRefreshed(
        'c-1',
        { accessTokenEnc: 'old-a', refreshTokenEnc: 'old-r' },
        next,
      );
      expect(ok).toBe(true);
      expect(delegate.calls[0]).toEqual({
        method: 'updateMany',
        args: {
          where: {
            id: 'c-1',
            accessTokenEnc: 'old-a',
            refreshTokenEnc: 'old-r',
          },
          // 갱신에 성공한 쪽이 이기므로, 진 쪽이 그사이 찍은 재연결 필요 표시도 함께 푼다.
          data: { ...next, status: 'ACTIVE', lastErrorCode: null },
        },
      });
    });

    it('matches a missing refresh token with null and reports zero rows as a lost race', async () => {
      const { repo, delegate } = setup();
      delegate.updateManyCount = 0;
      const ok = await repo.saveRefreshed(
        'c-1',
        { accessTokenEnc: 'old-a', refreshTokenEnc: null },
        { ...next, refreshTokenEnc: null },
      );
      expect(ok).toBe(false);
      expect(
        (delegate.calls[0].args.where as Record<string, unknown>)
          .refreshTokenEnc,
      ).toBeNull();
    });
  });

  describe('markNeedsReconnectIfUnchanged', () => {
    it('marks only an ACTIVE row whose tokens still equal what was read, and reports one row as success', async () => {
      const { repo, delegate } = setup();
      const ok = await repo.markNeedsReconnectIfUnchanged('c-1', {
        accessTokenEnc: 'old-a',
        refreshTokenEnc: 'old-r',
      });
      expect(ok).toBe(true);
      expect(delegate.calls[0]).toEqual({
        method: 'updateMany',
        args: {
          where: {
            id: 'c-1',
            accessTokenEnc: 'old-a',
            refreshTokenEnc: 'old-r',
            status: 'ACTIVE',
          },
          data: { status: 'NEEDS_RECONNECT', lastErrorCode: 'TOKEN_EXPIRED' },
        },
      });
    });

    it('matches a missing refresh token with null and reports zero rows as nothing marked', async () => {
      const { repo, delegate } = setup();
      delegate.updateManyCount = 0;
      const ok = await repo.markNeedsReconnectIfUnchanged('c-1', {
        accessTokenEnc: 'old-a',
        refreshTokenEnc: null,
      });
      expect(ok).toBe(false);
      expect(
        (delegate.calls[0].args.where as Record<string, unknown>)
          .refreshTokenEnc,
      ).toBeNull();
    });
  });

  describe('findDueForRefresh', () => {
    it('picks active rows by per-platform access cutoff or the TikTok refresh cutoff', async () => {
      const { repo, delegate } = setup();
      delegate.findManyResult = [{ id: 'c-1' }];
      const ig = new Date('2026-11-29T05:00:00.000Z');
      const tt = new Date('2026-11-23T07:00:00.000Z');
      const th = new Date('2026-11-30T05:00:00.000Z');
      const refresh = new Date('2026-12-23T05:00:00.000Z');
      expect(
        await repo.findDueForRefresh({
          accessBefore: { INSTAGRAM: ig, TIKTOK: tt, THREADS: th },
          tiktokRefreshBefore: refresh,
        }),
      ).toEqual([{ id: 'c-1' }]);
      const where = delegate.calls[0].args.where as Record<string, unknown>;
      expect(where.status).toBe('ACTIVE');
      expect(where.deletedAt).toBeNull();
      expect(where.OR).toEqual([
        { platform: 'INSTAGRAM', accessExpiresAt: { lte: ig } },
        { platform: 'TIKTOK', accessExpiresAt: { lte: tt } },
        { platform: 'THREADS', accessExpiresAt: { lte: th } },
        { platform: 'TIKTOK', refreshExpiresAt: { lte: refresh } },
      ]);
    });
  });

  describe('deletion requests', () => {
    it('creates a request with the completion time it is given', async () => {
      const { repo, deletions } = setup();
      await repo.createDeletionRequest({
        platform: 'THREADS',
        externalAccountId: 'th-1',
        confirmationCode: 'code-1',
        completedAt: NOW,
      });
      expect(deletions.calls[0].args).toEqual({
        data: {
          platform: 'THREADS',
          externalAccountId: 'th-1',
          confirmationCode: 'code-1',
          completedAt: NOW,
        },
      });
    });

    it('finds a request by confirmation code and returns only its completion time', async () => {
      const { repo, deletions } = setup();
      deletions.findFirstResult = { completedAt: NOW };
      expect(await repo.findDeletionRequest('code-1')).toEqual({
        completedAt: NOW,
      });
      expect(deletions.calls[0].args).toEqual({
        where: { confirmationCode: 'code-1', deletedAt: null },
        select: { completedAt: true },
      });
    });
  });

  describe('upsert', () => {
    it('keys on (creator, platform), reactivates and clears the error on reconnect', async () => {
      const { repo, delegate } = setup();
      expect(await repo.upsert('creator-1', 'TIKTOK', DATA)).not.toBeNull();
      const args = delegate.calls[0].args as {
        where: unknown;
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      };
      expect(args.where).toEqual({
        creatorId_platform: { creatorId: 'creator-1', platform: 'TIKTOK' },
      });
      expect(args.create).toMatchObject({
        creatorId: 'creator-1',
        platform: 'TIKTOK',
        ...DATA,
      });
      expect(args.update).toMatchObject({
        ...DATA,
        status: 'ACTIVE',
        lastErrorCode: null,
        deletedAt: null,
      });
      // 연결의 소유자·플랫폼은 덮어쓰지 않는다.
      expect(args.update).not.toHaveProperty('creatorId');
      expect(args.update).not.toHaveProperty('platform');
    });

    it('returns null when another creator already owns the external account', async () => {
      const { repo, delegate } = setup();
      delegate.upsertError = knownError('P2002', [
        'platform',
        'external_account_id',
      ]);
      expect(await repo.upsert('creator-2', 'TIKTOK', DATA)).toBeNull();
    });

    it('also recognizes the conflict when the target is an index name', async () => {
      const { repo, delegate } = setup();
      delegate.upsertError = knownError(
        'P2002',
        'sns_connections_platform_external_account_id_key',
      );
      expect(await repo.upsert('creator-2', 'TIKTOK', DATA)).toBeNull();
    });

    it('recognizes the conflict when the target is the live account index name', async () => {
      const { repo, delegate } = setup();
      delegate.upsertError = knownError(
        'P2002',
        'sns_connections_live_account_key',
      );
      expect(await repo.upsert('creator-2', 'TIKTOK', DATA)).toBeNull();
    });

    it('rethrows other unique violations and other errors', async () => {
      const { repo, delegate } = setup();
      delegate.upsertError = knownError('P2002', ['creator_id', 'platform']);
      await expect(repo.upsert('creator-1', 'TIKTOK', DATA)).rejects.toThrow();
      delegate.upsertError = new Error('connection lost');
      await expect(repo.upsert('creator-1', 'TIKTOK', DATA)).rejects.toThrow(
        'connection lost',
      );
    });
  });

  describe('markStatus', () => {
    it('sets the status and the error code, clearing the code when none is given', async () => {
      const { repo, delegate } = setup();
      await repo.markStatus('c-1', 'NEEDS_RECONNECT', 'TOKEN_EXPIRED');
      await repo.markStatus('c-1', 'ACTIVE');
      expect(delegate.calls[0].args).toEqual({
        where: { id: 'c-1' },
        data: { status: 'NEEDS_RECONNECT', lastErrorCode: 'TOKEN_EXPIRED' },
      });
      expect(delegate.calls[1].args).toEqual({
        where: { id: 'c-1' },
        data: { status: 'ACTIVE', lastErrorCode: null },
      });
    });
  });

  describe('recordRead', () => {
    it('records the time it is given and clears the previous error', async () => {
      const { repo, delegate } = setup();
      await repo.recordRead('c-1', NOW);
      expect(delegate.calls[0].args).toEqual({
        where: { id: 'c-1' },
        data: { lastReadAt: NOW, lastErrorCode: null },
      });
    });
  });

  describe('recordError', () => {
    it('stores only the error code and leaves the status alone', async () => {
      const { repo, delegate } = setup();
      await repo.recordError('c-1', 'RATE_LIMITED');
      expect(delegate.calls[0].args).toEqual({
        where: { id: 'c-1' },
        data: { lastErrorCode: 'RATE_LIMITED' },
      });
    });
  });
});

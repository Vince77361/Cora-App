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
  upsertError: Error | null = null;

  findFirst(args: Record<string, unknown>) {
    this.calls.push({ method: 'findFirst', args });
    return Promise.resolve(this.findFirstResult);
  }

  upsert(args: Record<string, unknown>) {
    this.calls.push({ method: 'upsert', args });
    if (this.upsertError) return Promise.reject(this.upsertError);
    return Promise.resolve({ id: 'row-1' });
  }

  update(args: Record<string, unknown>) {
    this.calls.push({ method: 'update', args });
    return Promise.resolve({ id: 'row-1' });
  }
}

function setup() {
  const delegate = new FakeSnsConnectionDelegate();
  const prisma = { snsConnection: delegate } as unknown as PrismaService;
  return { repo: new SnsConnectionsRepository(prisma), delegate };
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

  describe('findByAccount', () => {
    it('looks up by platform and external account, ignoring deleted rows', async () => {
      const { repo, delegate } = setup();
      await repo.findByAccount('THREADS', 'th-9');
      expect(delegate.calls[0].args.where).toEqual({
        platform: 'THREADS',
        externalAccountId: 'th-9',
        deletedAt: null,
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

  describe('markRead', () => {
    it('records the time it is given instead of reading the clock', async () => {
      const { repo, delegate } = setup();
      await repo.markRead('c-1', NOW);
      expect(delegate.calls[0].args).toEqual({
        where: { id: 'c-1' },
        data: { lastReadAt: NOW },
      });
    });
  });
});

import { SnsConnectionStatus } from '@prisma/client';
import { ConnectPlatform } from '../../src/core/integrations/platform-metrics';
import {
  LiveSnsConnection,
  RefreshCutoffs,
  RefreshedTokens,
  RevokeParams,
  SnsConnectionData,
  SnsConnectionsStore,
} from '../../src/matching/sns-metrics/sns-connections.repository';

export interface StoredSnsConnection {
  id: string;
  creatorId: string;
  platform: ConnectPlatform;
  externalAccountId: string;
  handle: string;
  scopes: string[];
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
  status: SnsConnectionStatus;
  lastReadAt: Date | null;
  lastErrorCode: string | null;
  consentedAt: Date;
  deletedAt: Date | null;
}

// 손으로 쓴 연결 저장소(메모리). Prisma 저장소와 같은 규칙을 따른다:
// 살아 있는 행 = 지워지지 않고 REVOKED가 아닌 행, 계정은 살아 있는 행끼리만 유일, saveRefreshed·markNeedsReconnectIfUnchanged는 기대값이 같을 때만 쓴다.
export class FakeSnsConnectionsStore implements SnsConnectionsStore {
  rows: StoredSnsConnection[] = [];
  deletionRequests: Array<{
    platform: string;
    externalAccountId: string;
    confirmationCode: string;
    completedAt: Date | null;
  }> = [];
  // 저장소가 인스타그램 거울에 쓰는 팔로워 수(연결 id별). 서비스가 포트의 값을 넘기는지 본다.
  private readonly followers = new Map<string, number | null>();
  private seq = 0;

  seed(
    row: Partial<StoredSnsConnection> &
      Pick<StoredSnsConnection, 'creatorId' | 'platform'>,
  ): StoredSnsConnection {
    const stored: StoredSnsConnection = {
      id: `conn-${++this.seq}`,
      externalAccountId: `acc-${this.seq}`,
      handle: `handle${this.seq}`,
      scopes: [],
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      refreshExpiresAt: null,
      status: 'ACTIVE',
      lastReadAt: null,
      lastErrorCode: null,
      consentedAt: new Date('2026-12-01T00:00:00.000Z'),
      deletedAt: null,
      ...row,
    };
    this.rows.push(stored);
    return stored;
  }

  followersOf(id: string): number | null | undefined {
    return this.followers.get(id);
  }

  get(id: string): StoredSnsConnection {
    const row = this.rows.find((r) => r.id === id);
    if (!row) throw new Error(`no row ${id}`);
    return row;
  }

  private isLive(r: StoredSnsConnection): boolean {
    return r.deletedAt === null && r.status !== 'REVOKED';
  }

  private toLive(r: StoredSnsConnection): LiveSnsConnection {
    return {
      id: r.id,
      creatorId: r.creatorId,
      platform: r.platform,
      externalAccountId: r.externalAccountId,
      handle: r.handle,
      status: r.status as 'ACTIVE' | 'NEEDS_RECONNECT',
      accessTokenEnc: r.accessTokenEnc,
      refreshTokenEnc: r.refreshTokenEnc,
      accessExpiresAt: r.accessExpiresAt,
      refreshExpiresAt: r.refreshExpiresAt,
      consentedAt: r.consentedAt,
    };
  }

  findLive(
    creatorId: string,
    platform: ConnectPlatform,
  ): Promise<LiveSnsConnection | null> {
    const r = this.rows.find(
      (x) =>
        this.isLive(x) && x.creatorId === creatorId && x.platform === platform,
    );
    return Promise.resolve(r ? this.toLive(r) : null);
  }

  findLiveById(id: string): Promise<LiveSnsConnection | null> {
    const r = this.rows.find((x) => this.isLive(x) && x.id === id);
    return Promise.resolve(r ? this.toLive(r) : null);
  }

  listLive(creatorId: string): Promise<LiveSnsConnection[]> {
    return Promise.resolve(
      this.rows
        .filter((x) => this.isLive(x) && x.creatorId === creatorId)
        .map((x) => this.toLive(x)),
    );
  }

  findLiveByAccount(
    platform: string,
    externalAccountId: string,
  ): Promise<{
    id: string;
    creatorId: string;
    status: SnsConnectionStatus;
  } | null> {
    const r = this.rows.find(
      (x) =>
        this.isLive(x) &&
        x.platform === platform &&
        x.externalAccountId === externalAccountId,
    );
    return Promise.resolve(
      r ? { id: r.id, creatorId: r.creatorId, status: r.status } : null,
    );
  }

  upsert(
    creatorId: string,
    platform: string,
    data: SnsConnectionData,
    mirror: { followers: number | null } = { followers: null },
  ): Promise<{ id: string } | null> {
    // 부분 유일 인덱스: 다른 행이 같은 계정을 살아 있는 채로 갖고 있으면 충돌이다.
    const taken = this.rows.some(
      (x) =>
        this.isLive(x) &&
        x.platform === platform &&
        x.externalAccountId === data.externalAccountId &&
        x.creatorId !== creatorId,
    );
    if (taken) return Promise.resolve(null);
    const existing = this.rows.find(
      (x) => x.creatorId === creatorId && x.platform === platform,
    );
    if (existing) {
      Object.assign(existing, data, {
        status: 'ACTIVE',
        lastErrorCode: null,
        deletedAt: null,
      });
      this.followers.set(existing.id, mirror.followers);
      return Promise.resolve({ id: existing.id });
    }
    const created = this.seed({
      creatorId,
      platform: platform as ConnectPlatform,
      ...data,
    });
    this.followers.set(created.id, mirror.followers);
    return Promise.resolve({ id: created.id });
  }

  revoke(id: string, p: RevokeParams): Promise<void> {
    Object.assign(this.get(id), {
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      refreshExpiresAt: null,
      scopes: [],
      status: 'REVOKED',
      lastErrorCode: p.reason,
      ...(p.deleted ? { deletedAt: p.at } : {}),
    });
    return Promise.resolve();
  }

  revokeAllForCreator(creatorId: string, reason: string): Promise<void> {
    for (const row of this.rows) {
      if (
        row.creatorId !== creatorId ||
        row.deletedAt ||
        row.status === 'REVOKED'
      ) {
        continue;
      }
      Object.assign(row, {
        accessTokenEnc: null,
        refreshTokenEnc: null,
        accessExpiresAt: null,
        refreshExpiresAt: null,
        scopes: [],
        status: 'REVOKED',
        lastErrorCode: reason,
      });
    }
    return Promise.resolve();
  }

  softDeleteAllForAccount(
    platform: string,
    externalAccountId: string,
    at: Date,
  ): Promise<number> {
    let count = 0;
    for (const r of this.rows) {
      if (
        r.platform === platform &&
        r.externalAccountId === externalAccountId &&
        r.deletedAt === null
      ) {
        count += 1;
        Object.assign(r, {
          accessTokenEnc: null,
          refreshTokenEnc: null,
          accessExpiresAt: null,
          refreshExpiresAt: null,
          scopes: [],
          status: 'REVOKED',
          lastErrorCode: 'DATA_DELETION',
          deletedAt: at,
        });
      }
    }
    return Promise.resolve(count);
  }

  saveRefreshed(
    id: string,
    expected: {
      accessTokenEnc: string | null;
      refreshTokenEnc: string | null;
    },
    next: RefreshedTokens,
  ): Promise<boolean> {
    const r = this.rows.find((x) => x.id === id);
    if (
      !r ||
      r.accessTokenEnc !== expected.accessTokenEnc ||
      r.refreshTokenEnc !== expected.refreshTokenEnc
    ) {
      return Promise.resolve(false);
    }
    // 저장소와 같게 상태도 ACTIVE로 되돌린다(진 쪽이 먼저 찍은 NEEDS_RECONNECT를 이긴 쪽이 푼다).
    Object.assign(r, next, { status: 'ACTIVE', lastErrorCode: null });
    return Promise.resolve(true);
  }

  markNeedsReconnectIfUnchanged(
    id: string,
    expected: {
      accessTokenEnc: string | null;
      refreshTokenEnc: string | null;
    },
  ): Promise<boolean> {
    const r = this.rows.find((x) => x.id === id);
    if (
      !r ||
      r.status !== 'ACTIVE' ||
      r.accessTokenEnc !== expected.accessTokenEnc ||
      r.refreshTokenEnc !== expected.refreshTokenEnc
    ) {
      return Promise.resolve(false);
    }
    Object.assign(r, {
      status: 'NEEDS_RECONNECT',
      lastErrorCode: 'TOKEN_EXPIRED',
    });
    return Promise.resolve(true);
  }

  findDueForRefresh(c: RefreshCutoffs): Promise<{ id: string }[]> {
    return Promise.resolve(
      this.rows
        .filter(
          (r) =>
            r.deletedAt === null &&
            r.status === 'ACTIVE' &&
            ((r.accessExpiresAt !== null &&
              r.accessExpiresAt <= c.accessBefore[r.platform]) ||
              (r.platform === 'TIKTOK' &&
                r.refreshExpiresAt !== null &&
                r.refreshExpiresAt <= c.tiktokRefreshBefore)),
        )
        .map((r) => ({ id: r.id })),
    );
  }

  markStatus(
    id: string,
    status: SnsConnectionStatus,
    lastErrorCode: string | null = null,
  ): Promise<void> {
    Object.assign(this.get(id), { status, lastErrorCode });
    return Promise.resolve();
  }

  recordRead(id: string, at: Date): Promise<void> {
    Object.assign(this.get(id), { lastReadAt: at, lastErrorCode: null });
    return Promise.resolve();
  }

  recordError(id: string, code: string): Promise<void> {
    this.get(id).lastErrorCode = code;
    return Promise.resolve();
  }

  createDeletionRequest(p: {
    platform: string;
    externalAccountId: string;
    confirmationCode: string;
    completedAt: Date;
  }): Promise<void> {
    this.deletionRequests.push(p);
    return Promise.resolve();
  }

  findDeletionRequest(
    code: string,
  ): Promise<{ completedAt: Date | null } | null> {
    const r = this.deletionRequests.find((x) => x.confirmationCode === code);
    return Promise.resolve(r ? { completedAt: r.completedAt } : null);
  }
}

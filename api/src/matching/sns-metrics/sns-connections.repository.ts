import { Injectable } from '@nestjs/common';
import {
  Prisma,
  SnsConnection as PrismaSnsConnection,
  SnsConnectionStatus,
  SnsPlatform as PrismaSnsPlatform,
} from '@prisma/client';
import {
  ApiMetricPlatform,
  CONNECT_PLATFORMS,
  ConnectPlatform,
} from '../../core/integrations/platform-metrics';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  ActiveSnsConnection,
  SnsConnectionsReader,
} from './sns-connections.reader';

// 연결을 저장할 때 호출한 쪽이 정하는 값. 토큰은 이미 봉한 값(…Enc)이고, 키가 없는 개발 환경에서는 null이다.
// handle을 소문자로 맞추는 일은 호출한 서비스가 한다(인스타그램 연결과 같은 규칙).
export interface SnsConnectionData {
  externalAccountId: string;
  handle: string;
  scopes: string[];
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
  consentedAt: Date;
}

// 서비스가 쓰는 살아 있는 연결 한 줄(지워지지 않고 REVOKED가 아닌 것). 토큰은 봉한 채(…Enc)로만 온다.
export interface LiveSnsConnection {
  id: string;
  creatorId: string;
  platform: ConnectPlatform;
  externalAccountId: string;
  handle: string;
  status: 'ACTIVE' | 'NEEDS_RECONNECT';
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
  consentedAt: Date;
}

// 인스타그램 연결을 저장할 때 거울 표(instagram_connections)에 함께 쓸 값. 다른 플랫폼은 쓰지 않는다.
export interface SnsMirrorData {
  followers: number | null;
}

// 해제하면서 어떤 값을 남길지. deleted면 행을 지운 것으로 표시한다(데이터 삭제 콜백).
export interface RevokeParams {
  reason: string;
  deleted: boolean;
  at: Date;
}

// 갱신한 토큰 한 쌍. 새 값은 이미 봉한 상태다.
export interface RefreshedTokens {
  accessTokenEnc: string;
  refreshTokenEnc: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
}

export interface RefreshCutoffs {
  // 플랫폼마다 "이 시각까지 만료되는 access token"을 갱신 대상으로 본다.
  accessBefore: Record<ConnectPlatform, Date>;
  // 틱톡 refresh token이 이 시각까지 만료되면 갱신 대상이다(갱신하면 refresh token도 새로 온다).
  tiktokRefreshBefore: Date;
}

const LIVE_SELECT = {
  id: true,
  creatorId: true,
  platform: true,
  externalAccountId: true,
  handle: true,
  status: true,
  accessTokenEnc: true,
  refreshTokenEnc: true,
  accessExpiresAt: true,
  refreshExpiresAt: true,
  consentedAt: true,
} as const;

// REVOKED는 "없는 연결"이고, 지워진 행도 없는 것이다. 새 연결 길은 CONNECT_PLATFORMS(인스타그램·틱톡·스레드)만 다룬다.
const LIVE_WHERE = {
  deletedAt: null,
  status: { not: 'REVOKED' },
  platform: { in: [...CONNECT_PLATFORMS] },
} as const satisfies Prisma.SnsConnectionWhereInput;

type LiveRow = Prisma.SnsConnectionGetPayload<{ select: typeof LIVE_SELECT }>;

// select가 platform을 PrismaSnsPlatform 전체로 돌려주므로, LIVE_WHERE가 거른 값으로 좁혀 준다.
function toLive(row: LiveRow): LiveSnsConnection {
  return {
    ...row,
    platform: row.platform as ConnectPlatform,
    status: row.status as 'ACTIVE' | 'NEEDS_RECONNECT',
  };
}

// 같은 계정을 다른 크리에이터가 먼저 연결했을 때 나는 (platform, external_account_id) 유일 제약 위반인가.
// (creator_id, platform) 위반은 같은 크리에이터의 동시 연결이라 여기서 삼키지 않고 다시 던진다.
// 이 유일 제약은 살아 있는 행(REVOKED·삭제 제외)에만 걸리는 부분 인덱스다.
function isAccountTaken(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  // target은 열 이름 배열이거나 인덱스 이름 문자열이다(부분 인덱스는 이름으로 올 수 있다).
  const text = Array.isArray(target)
    ? target.join(',')
    : typeof target === 'string'
      ? target
      : '';
  return (
    text.includes('external_account_id') ||
    text.includes('sns_connections_live_account_key')
  );
}

// 거울 표(instagram_connections)의 handle 유일 제약 위반인가. 다른 크리에이터의 거울(옛 행)이 같은 아이디를
// 갖고 있을 때 난다. creator_id 유일 위반(같은 크리에이터의 동시 연결)은 여기서 삼키지 않는다.
function isMirrorHandleTaken(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.length === 1 && target[0] === 'handle';
  }
  return (
    typeof target === 'string' &&
    target.includes('instagram_connections_handle')
  );
}

// 인스타그램 거울을 지운다. 지금 연결 해제(InstagramRepository.remove)와 같게 실제 삭제다:
// 줄을 남기면 handle 유일 제약이 그 아이디를 계속 막는다.
async function deleteMirror(
  tx: Prisma.TransactionClient,
  creatorIds: string[],
): Promise<void> {
  if (creatorIds.length === 0) return;
  await tx.instagramConnection.deleteMany({
    where: { creatorId: { in: creatorIds } },
  });
}

// Prisma는 이 저장소에서만 쓴다. 시각은 모두 인자로 받는다(여기서 new Date()를 쓰지 않는다).
// SnsConnectionsReader를 구현해, 읽기 경로(SnsMetricsService)는 이 클래스의 읽기 면만 안다.
@Injectable()
export class SnsConnectionsRepository extends SnsConnectionsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  // 지표를 읽는 길이 쓰는 한 줄. 갱신 토큰은 이 길에 필요 없어 아예 고르지 않는다.
  // ACTIVE가 아닌 연결(재연결 필요·해제)과 지워진 행은 없는 것으로 본다.
  async findActive(
    creatorId: string,
    platform: ApiMetricPlatform,
  ): Promise<ActiveSnsConnection | null> {
    const row = await this.prisma.snsConnection.findFirst({
      where: { creatorId, platform, status: 'ACTIVE', deletedAt: null },
      select: {
        id: true,
        creatorId: true,
        externalAccountId: true,
        handle: true,
        accessTokenEnc: true,
        accessExpiresAt: true,
      },
    });
    return row === null ? null : { ...row, platform };
  }

  // 같은 계정을 지금 누가 연결하고 있는지 본다. REVOKED와 지워진 행은 계정을 놓은 것이라 뺀다
  // (부분 유일 인덱스와 같은 기준). 토큰 열은 고르지 않는다.
  findLiveByAccount(
    platform: PrismaSnsPlatform,
    externalAccountId: string,
  ): Promise<{
    id: string;
    creatorId: string;
    status: SnsConnectionStatus;
  } | null> {
    return this.prisma.snsConnection.findFirst({
      where: {
        platform,
        externalAccountId,
        deletedAt: null,
        status: { not: 'REVOKED' },
      },
      select: { id: true, creatorId: true, status: true },
    });
  }

  async findLive(
    creatorId: string,
    platform: ConnectPlatform,
  ): Promise<LiveSnsConnection | null> {
    const row = await this.prisma.snsConnection.findFirst({
      where: { ...LIVE_WHERE, creatorId, platform },
      select: LIVE_SELECT,
    });
    return row === null ? null : toLive(row);
  }

  async findLiveById(id: string): Promise<LiveSnsConnection | null> {
    const row = await this.prisma.snsConnection.findFirst({
      where: { ...LIVE_WHERE, id },
      select: LIVE_SELECT,
    });
    return row === null ? null : toLive(row);
  }

  async listLive(creatorId: string): Promise<LiveSnsConnection[]> {
    const rows = await this.prisma.snsConnection.findMany({
      where: { ...LIVE_WHERE, creatorId },
      select: LIVE_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toLive);
  }

  // 크리에이터·플랫폼마다 한 줄((creator_id, platform) 유일)이고, 계정은 살아 있는 행끼리만 유일하다
  // ((platform, external_account_id) 부분 유일). 다시 연결하면 같은 줄을 덮어쓰며 ACTIVE로 되살리고 직전 오류를 지운다.
  // 계정을 다른 크리에이터가 먼저 연결했으면 null이다.
  // 인스타그램이면 같은 트랜잭션에서 거울(instagram_connections)과 프로필의 인스타그램 아이디도 쓴다(3단계 설계 5.3):
  // 연결·해제·콜백·탈퇴 어느 길로 바뀌어도 두 표가 어긋나지 않게 쓰는 곳을 여기 하나로 모은다.
  // 거울 아이디를 다른 크리에이터가 갖고 있으면 두 표 모두 되돌리고 null이다(계정을 먼저 가진 경우와 같은 409).
  async upsert(
    creatorId: string,
    platform: PrismaSnsPlatform,
    data: SnsConnectionData,
    mirror: SnsMirrorData = { followers: null },
  ): Promise<PrismaSnsConnection | null> {
    const save = (client: Prisma.TransactionClient) =>
      client.snsConnection.upsert({
        where: { creatorId_platform: { creatorId, platform } },
        create: { creatorId, platform, ...data },
        update: {
          ...data,
          status: 'ACTIVE',
          lastErrorCode: null,
          deletedAt: null,
        },
      });
    try {
      if (platform !== 'INSTAGRAM') return await save(this.prisma);
      return await this.prisma.$transaction(async (tx) => {
        const row = await save(tx);
        // 토큰은 거울에 두지 않는다(새 표에만 봉해 둔다). 갱신 시각은 연결한 시각이다(여기서 new Date()를 쓰지 않는다).
        const mirrored = {
          handle: data.handle,
          followers: mirror.followers,
          tokenEnc: null,
          refreshedAt: data.consentedAt,
        };
        await tx.instagramConnection.upsert({
          where: { creatorId },
          create: { creatorId, ...mirrored },
          update: { ...mirrored, deletedAt: null },
        });
        // 프로필의 인스타그램 아이디는 연결된 계정으로 덮어쓴다(직접 적은 값과 어긋나지 않게). 프로필이 없으면 할 일이 없다.
        await tx.creatorProfile.updateMany({
          where: { userId: creatorId, deletedAt: null },
          data: { instagramHandle: data.handle },
        });
        return row;
      });
    } catch (error) {
      if (isAccountTaken(error) || isMirrorHandleTaken(error)) return null;
      throw error;
    }
  }

  // 토큰과 만료를 지워 더 읽지 못하게 한다. 행은 남기고(다시 연결하면 같은 행이 살아난다), 삭제 콜백이면 지운 것으로 표시한다.
  // 인스타그램 행이면 같은 트랜잭션에서 그 크리에이터의 거울을 지운다(해제·해제 콜백 모두 이 길이다).
  async revoke(id: string, p: RevokeParams): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.snsConnection.update({
        where: { id },
        select: { creatorId: true, platform: true },
        data: {
          accessTokenEnc: null,
          refreshTokenEnc: null,
          accessExpiresAt: null,
          refreshExpiresAt: null,
          scopes: [],
          status: 'REVOKED',
          lastErrorCode: p.reason,
          ...(p.deleted ? { deletedAt: p.at } : {}),
        },
      });
      if (row.platform === 'INSTAGRAM') {
        await deleteMirror(tx, [row.creatorId]);
      }
    });
  }

  // 회원 탈퇴: 그 크리에이터의 해제되지 않은 연결을 플랫폼과 상관없이 모두 해제한다(새 연결 길이 없는 플랫폼의 행도 토큰이 있을 수 있다).
  // 이미 REVOKED인 행은 토큰이 비어 있어 건드리지 않는다. 몇 번을 불러도 같은 결과다.
  // 인스타그램 거울도 같은 트랜잭션에서 지운다. 탈퇴라 연결 행이 없던 거울(옮기지 못한 옛 행)도 남길 까닭이 없어 함께 지운다.
  async revokeAllForCreator(creatorId: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.snsConnection.updateMany({
        where: { creatorId, deletedAt: null, status: { not: 'REVOKED' } },
        data: {
          accessTokenEnc: null,
          refreshTokenEnc: null,
          accessExpiresAt: null,
          refreshExpiresAt: null,
          scopes: [],
          status: 'REVOKED',
          lastErrorCode: reason,
        },
      });
      await deleteMirror(tx, [creatorId]);
    });
  }

  // 데이터 삭제 콜백: 그 계정(platform, external_account_id)의 지워지지 않은 행을 모두 지운 것으로 표시한다.
  // 먼저 해제된 REVOKED 행과 다른 크리에이터의 옛 행도 계정 아이디·핸들을 갖고 있어, status로 거르지 않는다.
  // 살아 있는 행의 토큰도 같은 문장에서 비운다(이미 비어 있으면 그대로다).
  // 인스타그램이면 그 행들의 크리에이터 거울도 같은 트랜잭션에서 지운다((creator_id, platform) 유일이라
  // 이 계정을 가리키는 행의 크리에이터에게는 지금 이 계정 말고 다른 인스타그램 연결이 없다).
  // 지운 행 수를 돌려준다(0이면 콜백과 맞는 연결이 없었다).
  async softDeleteAllForAccount(
    platform: PrismaSnsPlatform,
    externalAccountId: string,
    at: Date,
  ): Promise<number> {
    const where = { platform, externalAccountId, deletedAt: null };
    const data = {
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      refreshExpiresAt: null,
      scopes: [],
      status: 'REVOKED' as const,
      lastErrorCode: 'DATA_DELETION',
      deletedAt: at,
    };
    if (platform !== 'INSTAGRAM') {
      return (await this.prisma.snsConnection.updateMany({ where, data }))
        .count;
    }
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.snsConnection.findMany({
        where,
        select: { creatorId: true },
      });
      const { count } = await tx.snsConnection.updateMany({ where, data });
      await deleteMirror(
        tx,
        rows.map((r) => r.creatorId),
      );
      return count;
    });
  }

  // 읽은 토큰 값이 그대로일 때만 새 토큰을 저장한다. 다른 작업이 먼저 갱신했으면 0행이라 false다
  // (플랫폼 호출을 DB 트랜잭션 안에 두지 않으려고 잠금 대신 쓰는 조건부 저장; 설계 Ruling 13).
  // 값이 null일 때 Prisma의 `null` 비교는 IS NULL로 나가므로 IS NOT DISTINCT FROM과 같다.
  // 상태도 ACTIVE로 되돌린다: 같은 연결을 동시에 갱신한 진 쪽이 이긴 쪽의 저장 전에 NEEDS_RECONNECT를 찍었을 수 있고,
  // 이긴 쪽의 새 토큰은 멀쩡하기 때문이다. 해제·삭제·재연결로 토큰이 바뀐 행은 조건에 걸려 0행이라 되살리지 않는다.
  async saveRefreshed(
    id: string,
    expected: {
      accessTokenEnc: string | null;
      refreshTokenEnc: string | null;
    },
    next: RefreshedTokens,
  ): Promise<boolean> {
    const result = await this.prisma.snsConnection.updateMany({
      where: {
        id,
        accessTokenEnc: expected.accessTokenEnc,
        refreshTokenEnc: expected.refreshTokenEnc,
      },
      data: {
        accessTokenEnc: next.accessTokenEnc,
        refreshTokenEnc: next.refreshTokenEnc,
        accessExpiresAt: next.accessExpiresAt,
        refreshExpiresAt: next.refreshExpiresAt,
        status: 'ACTIVE',
        lastErrorCode: null,
      },
    });
    return result.count === 1;
  }

  // 읽어 둔 토큰이 그대로인 ACTIVE 행만 재연결 필요로 바꾼다. 그사이 다른 작업이 갱신했거나 크리에이터가 재연결해
  // 토큰이 바뀌었으면 0행이라 false다(멀쩡한 연결을 덮지 않는다).
  async markNeedsReconnectIfUnchanged(
    id: string,
    expected: {
      accessTokenEnc: string | null;
      refreshTokenEnc: string | null;
    },
  ): Promise<boolean> {
    const result = await this.prisma.snsConnection.updateMany({
      where: {
        id,
        accessTokenEnc: expected.accessTokenEnc,
        refreshTokenEnc: expected.refreshTokenEnc,
        status: 'ACTIVE',
      },
      data: { status: 'NEEDS_RECONNECT', lastErrorCode: 'TOKEN_EXPIRED' },
    });
    return result.count === 1;
  }

  // 하루 작업이 갱신할 연결. ACTIVE만 본다(재연결이 필요한 연결은 갱신해도 소용없다).
  async findDueForRefresh(c: RefreshCutoffs): Promise<{ id: string }[]> {
    return this.prisma.snsConnection.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          ...CONNECT_PLATFORMS.map((platform) => ({
            platform,
            accessExpiresAt: { lte: c.accessBefore[platform] },
          })),
          {
            platform: 'TIKTOK' as const,
            refreshExpiresAt: { lte: c.tiktokRefreshBefore },
          },
        ],
      },
      select: { id: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  // 상태가 바뀌면 직전 오류 코드는 새 값으로 바꾼다(주지 않으면 지운다).
  async markStatus(
    id: string,
    status: SnsConnectionStatus,
    lastErrorCode: string | null = null,
  ): Promise<void> {
    await this.prisma.snsConnection.update({
      where: { id },
      data: { status, lastErrorCode },
    });
  }

  // 정상으로 읽은 시각을 남기고 직전 오류를 지운다. 시각은 호출한 쪽이 정한다.
  async recordRead(id: string, at: Date): Promise<void> {
    await this.prisma.snsConnection.update({
      where: { id },
      data: { lastReadAt: at, lastErrorCode: null },
    });
  }

  // 못 읽은 날의 종류(NOT_OWNED·RATE_LIMITED 등)만 남긴다. 상태는 바꾸지 않는다.
  async recordError(id: string, code: string): Promise<void> {
    await this.prisma.snsConnection.update({
      where: { id },
      data: { lastErrorCode: code },
    });
  }

  // 데이터 삭제 콜백이 받은 요청. 확인 코드로 처리 상태를 조회하게 한다(Meta 요구).
  async createDeletionRequest(p: {
    platform: PrismaSnsPlatform;
    externalAccountId: string;
    confirmationCode: string;
    completedAt: Date;
  }): Promise<void> {
    await this.prisma.snsDataDeletionRequest.create({ data: p });
  }

  async findDeletionRequest(
    code: string,
  ): Promise<{ completedAt: Date | null } | null> {
    return this.prisma.snsDataDeletionRequest.findFirst({
      where: { confirmationCode: code, deletedAt: null },
      select: { completedAt: true },
    });
  }
}

// 서비스가 저장소에서 쓰는 면. 시험은 이 모양의 손으로 쓴 가짜(FakeSnsConnectionsStore)를 쓴다.
// upsert는 서비스가 id만 쓰므로 그만큼만 요구한다(가짜가 Prisma 행 전체를 흉내 내지 않게).
export type SnsConnectionsStore = Pick<
  SnsConnectionsRepository,
  | 'findLive'
  | 'findLiveById'
  | 'listLive'
  | 'findLiveByAccount'
  | 'revoke'
  | 'revokeAllForCreator'
  | 'softDeleteAllForAccount'
  | 'saveRefreshed'
  | 'findDueForRefresh'
  | 'markStatus'
  | 'markNeedsReconnectIfUnchanged'
  | 'recordRead'
  | 'recordError'
  | 'createDeletionRequest'
  | 'findDeletionRequest'
> & {
  upsert(
    creatorId: string,
    platform: PrismaSnsPlatform,
    data: SnsConnectionData,
    mirror?: SnsMirrorData,
  ): Promise<{ id: string } | null>;
};

import { Injectable } from '@nestjs/common';
import {
  Prisma,
  SnsConnection as PrismaSnsConnection,
  SnsConnectionStatus,
  SnsPlatform as PrismaSnsPlatform,
} from '@prisma/client';
import { ApiMetricPlatform } from '../../core/integrations/platform-metrics';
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

// 같은 계정을 다른 크리에이터가 먼저 연결했을 때 나는 (platform, external_account_id) 유일 제약 위반인가.
// (creator_id, platform) 위반은 같은 크리에이터의 동시 연결이라 여기서 삼키지 않고 다시 던진다.
function isAccountTaken(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  // target은 열 이름 배열이거나 인덱스 이름 문자열이다.
  const text = Array.isArray(target)
    ? target.join(',')
    : typeof target === 'string'
      ? target
      : '';
  return text.includes('external_account_id');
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

  // 같은 계정이 이미 누구에게 연결돼 있는지 본다(연결 상태와 무관하게 지워지지 않은 행).
  findByAccount(
    platform: PrismaSnsPlatform,
    externalAccountId: string,
  ): Promise<PrismaSnsConnection | null> {
    return this.prisma.snsConnection.findFirst({
      where: { platform, externalAccountId, deletedAt: null },
    });
  }

  // 크리에이터·플랫폼마다 한 줄((creator_id, platform) 유일)이고 계정도 유일하다((platform, external_account_id) 유일).
  // 다시 연결하면 같은 줄을 덮어쓰며 ACTIVE로 되살리고 직전 오류를 지운다. 계정을 다른 크리에이터가 먼저 연결했으면 null이다.
  async upsert(
    creatorId: string,
    platform: PrismaSnsPlatform,
    data: SnsConnectionData,
  ): Promise<PrismaSnsConnection | null> {
    try {
      return await this.prisma.snsConnection.upsert({
        where: { creatorId_platform: { creatorId, platform } },
        create: { creatorId, platform, ...data },
        update: {
          ...data,
          status: 'ACTIVE',
          lastErrorCode: null,
          deletedAt: null,
        },
      });
    } catch (error) {
      if (isAccountTaken(error)) return null;
      throw error;
    }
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

  async markRead(id: string, at: Date): Promise<void> {
    await this.prisma.snsConnection.update({
      where: { id },
      data: { lastReadAt: at },
    });
  }
}

import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DevicePlatform } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface DeviceRow {
  id: string;
  token: string;
  platform: DevicePlatform;
}

// 유일성은 해시로 건다(스키마 주석). 같은 토큰은 항상 같은 해시다.
export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class DevicesRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 같은 토큰이 이미 있으면 소유자와 종류, 마지막 사용 시각을 지금 값으로 바꾼다(다른 사용자에게 있었어도 옮긴다).
  // 사용자 행은 외래키가 걸릴 자리일 뿐이다. /me보다 먼저 불려도 실패하지 않도록 consents.repository와 같은 방식으로 만든다.
  async upsert(
    userId: string,
    token: string,
    platform: DevicePlatform,
    at: Date,
  ): Promise<void> {
    const user = await this.prisma.user.upsert({
      where: { id: userId },
      create: { id: userId },
      update: {},
      select: { deletedAt: true },
    });
    // 탈퇴한 사용자의 기기는 등록하지 않는다. 탈퇴 정리 중에 다른 인스턴스의 게이트가 아직 "탈퇴 안 함"을 기억하고 있으면
    // 요청이 들어올 수 있고, 그러면 기기 정리(devices 참여자)가 지운 뒤에 토큰이 다시 생겨 버린다.
    if (user.deletedAt !== null) return;
    await this.prisma.deviceToken.upsert({
      where: { tokenHash: hashDeviceToken(token) },
      create: {
        userId,
        token,
        tokenHash: hashDeviceToken(token),
        platform,
        lastUsedAt: at,
      },
      update: { userId, platform, lastUsedAt: at },
    });
  }

  // 사용자의 기기 가운데 최근 것 `keep`개만 남기고 나머지를 지운다. 토큰을 계속 새로 올려 행을 쌓는 것을 막는다.
  async pruneOldest(userId: string, keep: number): Promise<void> {
    const stale = await this.prisma.deviceToken.findMany({
      where: { userId },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      skip: keep,
      select: { id: true },
    });
    if (stale.length === 0) return;
    await this.prisma.deviceToken.deleteMany({
      where: { id: { in: stale.map((row) => row.id) } },
    });
  }

  // 내 것만 지운다. 없거나 남의 것이면 아무 일도 없다.
  async deleteByToken(userId: string, token: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({
      where: { tokenHash: hashDeviceToken(token), userId },
    });
  }

  listForUser(userId: string): Promise<DeviceRow[]> {
    return this.prisma.deviceToken.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, token: true, platform: true },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({ where: { id } });
  }

  async deleteAllFor(userId: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({ where: { userId } });
  }
}

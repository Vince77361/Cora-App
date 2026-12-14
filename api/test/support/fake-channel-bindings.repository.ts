import { SnsPlatform } from '@prisma/client';
import {
  ChannelBindingRow,
  ChannelBindingsRepository,
} from '../../src/accounts/creators/channel-bindings.repository';

// 부분 유일 인덱스(플랫폼+외부 id, 만든 사람+플랫폼)를 흉내 내는 손 구현. 진짜 인덱스는 DB 시험이 본다.
export class FakeChannelBindingsRepository extends ChannelBindingsRepository {
  readonly rows: ChannelBindingRow[] = [];
  // create 직전에 다른 요청이 먼저 묶은 상황을 만든다(경합 시험).
  beforeCreate: (() => void) | null = null;

  constructor() {
    super(null as never);
  }

  findLiveByCreator(
    creatorId: string,
    platform: SnsPlatform,
  ): Promise<ChannelBindingRow | null> {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.creatorId === creatorId &&
          r.platform === platform &&
          r.deletedAt === null,
      ) ?? null,
    );
  }

  findLiveByExternalId(
    platform: SnsPlatform,
    externalId: string,
  ): Promise<ChannelBindingRow | null> {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.platform === platform &&
          r.externalId === externalId &&
          r.deletedAt === null,
      ) ?? null,
    );
  }

  add(creatorId: string, platform: SnsPlatform, externalId: string): void {
    this.rows.push({
      id: `${this.rows.length + 1}`,
      creatorId,
      platform,
      externalId,
      createdAt: new Date(),
      deletedAt: null,
    });
  }

  create(
    creatorId: string,
    platform: SnsPlatform,
    externalId: string,
  ): Promise<'CREATED' | 'CONFLICT'> {
    const hook = this.beforeCreate;
    this.beforeCreate = null;
    hook?.();
    const live = this.rows.filter((r) => r.deletedAt === null);
    const clash = live.some(
      (r) =>
        r.platform === platform &&
        (r.externalId === externalId || r.creatorId === creatorId),
    );
    if (clash) return Promise.resolve('CONFLICT');
    this.add(creatorId, platform, externalId);
    return Promise.resolve('CREATED');
  }

  softDelete(
    creatorId: string,
    platform: SnsPlatform,
    at: Date,
  ): Promise<boolean> {
    let changed = false;
    for (const r of this.rows) {
      if (
        r.creatorId === creatorId &&
        r.platform === platform &&
        r.deletedAt === null
      ) {
        r.deletedAt = at;
        changed = true;
      }
    }
    return Promise.resolve(changed);
  }

  deleteAllOfCreator(creatorId: string): Promise<number> {
    const before = this.rows.length;
    const kept = this.rows.filter((r) => r.creatorId !== creatorId);
    this.rows.splice(0, this.rows.length, ...kept);
    return Promise.resolve(before - kept.length);
  }
}

import { Injectable } from '@nestjs/common';
import { Prisma, User, UserRole } from '@prisma/client';
import { securityLog } from '../../core/common/logging/security-log';
import { MeModel } from './dto/me.model';
import { UsersRepository } from './users.repository';

// 동의 필요 여부는 컨트롤러가 ConsentsService에서 붙인다(서비스는 사용자 행만 안다).
export type MeBasics = Pick<MeModel, 'id' | 'role'>;

function toMe(user: User): MeBasics {
  return { id: user.id, role: user.role };
}

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  // 첫 로그인은 Supabase Auth에만 사용자가 있으므로 여기서 우리 쪽 행을 만든다.
  async getMe(userId: string): Promise<MeBasics> {
    return toMe(await this.users.upsert(userId));
  }

  // 읽기 전용이라 사용자 행을 만들지 않는다. 행이 없거나 역할을 아직 안 골랐으면 null.
  async getRole(userId: string): Promise<UserRole | null> {
    return (await this.users.findById(userId))?.role ?? null;
  }

  // 역할은 나중에 바꿀 수 있다(기획). 행이 없으면 먼저 만든다.
  async setRole(userId: string, role: UserRole): Promise<MeBasics> {
    const before = await this.users.upsert(userId);
    const updated = await this.users.updateRole(userId, role);
    // 역할은 접근 범위를 바꾸므로 이전 값과 새 값을 남긴다.
    securityLog('ROLE_CHANGED', {
      userId,
      result: 'ALLOWED',
      reason: `${before.role ?? 'NONE'}→${role}`,
    });
    return toMe(updated);
  }

  // 운영 명령(suspend-user·unsuspend-user)이 감사 기록과 같은 트랜잭션에서 부른다. 정지는 사용자 행의 표시 하나만 바꾸고
  // 협업·돈·알림·작업 큐는 건드리지 않는다. 막는 일은 인증 가드(SuspendedUserGate)가 한다.
  suspend(
    userId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<'SUSPENDED' | 'ALREADY' | 'NOT_FOUND'> {
    return this.users.suspend(userId, now, tx);
  }

  unsuspend(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<'RESUMED' | 'NOT_SUSPENDED' | 'NOT_FOUND'> {
    return this.users.unsuspend(userId, tx);
  }
}

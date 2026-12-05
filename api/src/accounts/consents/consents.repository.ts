import { Injectable } from '@nestjs/common';
import { ConsentKind, ConsentVia } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface ConsentRow {
  kind: ConsentKind;
  version: string;
}

export interface NewConsent extends ConsentRow {
  via: ConsentVia;
  recordedAt: Date;
}

// 동의 기록은 더하기만 한다. 고치거나 지우는 메서드를 만들지 않는다.
@Injectable()
export class ConsentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // (user_id, kind, version) 유일 인덱스로 읽는다. 사용자당 줄이 몇 개뿐이라 한 번의 조회로 끝난다.
  listForUser(userId: string): Promise<ConsentRow[]> {
    return this.prisma.userConsent.findMany({
      where: { userId },
      select: { kind: true, version: true },
    });
  }

  // 같은 (사용자, 종류, 버전)이 이미 있으면 건너뛴다: 재시도와 동시 요청이 겹줄을 만들지 않는다.
  // 사용자 행은 외래키가 걸릴 자리일 뿐이다. /me보다 먼저 불려도 실패하지 않도록 users.repository의 upsert와 같은 방식으로 만든다.
  async record(userId: string, rows: NewConsent[]): Promise<void> {
    await this.prisma.user.upsert({
      where: { id: userId },
      create: { id: userId },
      update: {},
    });
    if (rows.length === 0) return;
    await this.prisma.userConsent.createMany({
      data: rows.map((row) => ({ userId, ...row })),
      skipDuplicates: true,
    });
  }
}

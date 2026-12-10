import { Injectable } from '@nestjs/common';
import { PayoutAccount } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface PayoutAccountData {
  bankCode: string;
  accountNumberEnc: string;
  accountLast4: string;
  holderName: string;
}

@Injectable()
export class PayoutAccountsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지워진(deleted_at) 행은 없는 것으로 본다.
  findByCreatorId(creatorId: string): Promise<PayoutAccount | null> {
    return this.prisma.payoutAccount.findFirst({
      where: { creatorId, deletedAt: null },
    });
  }

  // 크리에이터당 한 줄(creator_id 유니크). 다시 등록하면 같은 줄을 덮어쓴다.
  upsert(creatorId: string, data: PayoutAccountData): Promise<PayoutAccount> {
    return this.prisma.payoutAccount.upsert({
      where: { creatorId },
      create: { creatorId, ...data },
      update: { ...data, deletedAt: null },
    });
  }

  // 탈퇴 때 실명과 암호화한 계좌번호를 비우고 지워진 것으로 표시한다. 두 칸은 NOT NULL이라 빈 문자열로 비운다
  // (null로 바꾸려면 마이그레이션이 필요하다). 은행 코드와 뒤 4자리는 지급 대조용으로 남긴다.
  // deleted_at이 비어 있는 행만 고르므로 몇 번 불려도 결과가 같다. 반환값은 비운 행 수다.
  async erase(creatorId: string, now: Date): Promise<number> {
    const result = await this.prisma.payoutAccount.updateMany({
      where: { creatorId, deletedAt: null },
      data: { holderName: '', accountNumberEnc: '', deletedAt: now },
    });
    return result.count;
  }
}

import type { Prisma, PrismaClient } from '@prisma/client';
import { BID_RESPONSE_DAYS } from '../../src/collab/bids/bid-rules';
import {
  buildBidTerms,
  defaultsOfStore,
} from '../../src/accounts/stores/reward-terms';
import { createOffer, type TestOfferInput } from './create-offer';

type Client = PrismaClient | Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedBidOfferInput extends Partial<
  Omit<TestOfferInput, 'storeId' | 'creatorId' | 'createdAt' | 'kind'>
> {
  storeId: string;
  creatorId: string;
  amount: number;
  createdAt: Date;
}

// 입찰 오퍼(kind BID)를 DB에 바로 만든다. POST /bids를 거치지 않고 입찰이 이미 있는 상태를 시험할 때 쓴다.
// 조건은 서버와 같은 buildBidTerms로 그 광고주의 기본 조건에서 만든다(형식, 식사권, 단가, 사용권이 실제 입찰과 같다).
// 응답 기한은 보낸 시각 + 2일이다. 상태·기한 같은 열은 over로 바꾼다.
export async function seedBidOffer(prisma: Client, input: SeedBidOfferInput) {
  const { storeId, creatorId, amount, createdAt, ...over } = input;
  const store = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
  });
  const terms = buildBidTerms(defaultsOfStore(store), amount);
  return createOffer(prisma, {
    storeId,
    creatorId,
    kind: 'BID',
    bidAmount: amount,
    status: 'SENT',
    createdAt,
    expiresAt: new Date(createdAt.getTime() + BID_RESPONSE_DAYS * DAY_MS),
    format: terms.format,
    voucherName: terms.voucherName,
    voucherValue: terms.voucherValue,
    voucherPeople: terms.voucherPeople,
    fixedCash: terms.fixedCash,
    viewRatePerThousand: terms.viewRatePerThousand,
    perViewCap: terms.perViewCap,
    usageRights: terms.usageRights,
    ...over,
  });
}

import { randomUUID } from 'node:crypto';
import type {
  CollaborationStage,
  ContentFormat,
  IndustryCategory,
  PaymentStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';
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
  // 시험 앱의 기본 게이트(setup-env: 인스타그램만 열림)와 같게 넘긴다. 3단계부터 릴스 조회수 수당도 게이트를 본다.
  const terms = buildBidTerms(defaultsOfStore(store), amount, {
    openPlatforms: ['INSTAGRAM'],
  });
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

export interface SeedBidCreatorInput {
  name: string;
  // 이미 있는 크리에이터 사용자(예: 토큰으로 로그인하는 user-b)에게 후보 재료를 붙일 때. 비우면 새 사용자를 만든다.
  userId?: string;
  regionSido?: string | null;
  regionSigungu?: string | null;
  nationwide?: boolean;
  contentFocus?: string | null;
  // 인스타그램 연결. false면 연결이 없다(후보가 아니다).
  instagram?: boolean;
  followers?: number | null;
  // 대표 게시물. 차례대로 1번부터 자리를 받는다. 비우면 사진 한 장(created_at = 2026-11-01).
  posts?: {
    kind?: 'PHOTO' | 'VIDEO';
    createdAt?: Date;
    thumbnailPath?: string | null;
    deleted?: boolean;
    // 신고로 숨긴 게시물(hidden_at이 있음).
    hidden?: boolean;
  }[];
  // 협업 원칙. null이면 원칙이 없다.
  principles?: {
    fields: IndustryCategory[];
    blockedIndustries?: IndustryCategory[];
  } | null;
}

// 입찰 후보가 될 수 있는 크리에이터를 DB에 바로 만든다: 사용자, 프로필, 인스타그램 연결, 대표 게시물, 원칙.
// 후보 조건을 하나씩 빼 보려고 각 재료를 끌 수 있다. 만든 크리에이터의 id를 돌려준다.
export async function seedBidCreator(
  prisma: Client,
  input: SeedBidCreatorInput,
): Promise<string> {
  const userId = input.userId ?? randomUUID();
  if (!input.userId) {
    await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
  }
  const nationwide = input.nationwide ?? false;
  await prisma.creatorProfile.create({
    data: {
      userId,
      displayName: input.name,
      contentFocus: input.contentFocus ?? null,
      nationwide,
      regionSido: nationwide ? null : (input.regionSido ?? '서울특별시'),
      regionSigungu: nationwide ? null : (input.regionSigungu ?? '성동구'),
    },
  });
  if (input.instagram ?? true) {
    await prisma.instagramConnection.create({
      data: {
        creatorId: userId,
        handle: `ig_${userId.slice(0, 8)}`,
        followers: input.followers ?? null,
        refreshedAt: new Date('2026-11-01T00:00:00.000Z'),
      },
    });
  }
  const posts = input.posts ?? [{}];
  let position = 0;
  for (const post of posts) {
    position += 1;
    await prisma.featuredPost.create({
      data: {
        creatorId: userId,
        position,
        source: 'GALLERY',
        kind: post.kind ?? 'PHOTO',
        mediaPath: `featured-posts/${userId}/${position}.jpg`,
        thumbnailPath: post.thumbnailPath ?? null,
        caption: `${input.name}의 한 줄`,
        createdAt: post.createdAt ?? new Date('2026-11-01T00:00:00.000Z'),
        deletedAt: post.deleted ? new Date('2026-11-02T00:00:00.000Z') : null,
        hiddenAt: post.hidden ? new Date('2026-11-03T00:00:00.000Z') : null,
      },
    });
  }
  if (input.principles) {
    await prisma.creatorPrinciples.create({
      data: {
        creatorId: userId,
        fields: input.principles.fields,
        blockedIndustries: input.principles.blockedIndustries ?? [],
        faceOk: true,
        scriptOk: true,
        honestReview: true,
        feeBand: 'W300K',
        trialDays: 'ANY',
      },
    });
  }
  return userId;
}

// 입찰 오퍼에 이어진 협업을 DB에 바로 만든다. paid면 승인된 결제 행을 함께 만든다(예산 표의 "결제됨").
export async function seedBidCollaboration(
  prisma: Client,
  input: {
    offer: { id: string; storeId: string; creatorId: string };
    ownerId: string;
    stage: CollaborationStage;
    paid?: boolean;
    // 결제 행만 있고 승인되지 않은 경우를 보려고 결제 상태를 바꾼다.
    paymentStatus?: PaymentStatus;
    // 협업의 콘텐츠 형식. 기본은 릴스다.
    format?: ContentFormat;
  },
) {
  const { offer, ownerId, stage } = input;
  const collaboration = await prisma.collaboration.create({
    data: {
      kind: 'STORE_OFFER',
      stage,
      commissionerId: ownerId,
      creatorId: offer.creatorId,
      offerId: offer.id,
      storeId: offer.storeId,
      terms: { format: input.format ?? 'REELS', pieces: 1, fixedCash: 0 },
      settlementMethod: 'PER_VIEW',
    },
  });
  const status = input.paymentStatus ?? (input.paid ? 'APPROVED' : null);
  if (status) {
    await prisma.payment.create({
      data: {
        collaborationId: collaboration.id,
        amountEscrow: 100000,
        amountFee: 10000,
        feeRate: 10,
        method: 'CARD',
        status,
        requestedAt: new Date('2026-11-30T00:00:00.000Z'),
        approvedAt:
          status === 'APPROVED' ? new Date('2026-11-30T00:00:00.000Z') : null,
      },
    });
  }
  return collaboration;
}

// 크리에이터의 정산까지 끝난 협업 하나(어느 광고주든). 예상 조회수가 정산의 최종 조회수 평균을 쓰는지 볼 때 쓴다.
// 오퍼는 닫힌 수락이라 열린 오퍼로 세지 않는다.
export async function seedSettledViews(
  prisma: Client,
  input: {
    storeId: string;
    ownerId: string;
    creatorId: string;
    finalViews: number | null;
    format?: ContentFormat;
  },
) {
  const at = new Date('2026-11-01T00:00:00.000Z');
  const offer = await createOffer(prisma, {
    storeId: input.storeId,
    creatorId: input.creatorId,
    status: 'ACCEPTED',
    createdAt: at,
    expiresAt: new Date(at.getTime() + 7 * DAY_MS),
    acceptedAt: at,
    closedAt: at,
  });
  const collaboration = await seedBidCollaboration(prisma, {
    offer: { ...offer, storeId: input.storeId },
    ownerId: input.ownerId,
    stage: 'SETTLED',
    paid: true,
    format: input.format,
  });
  await prisma.settlement.create({
    data: {
      collaborationId: collaboration.id,
      finalViews: input.finalViews,
      payoutAmount: 0,
      refundAmount: 0,
      settledAt: at,
    },
  });
  return collaboration;
}

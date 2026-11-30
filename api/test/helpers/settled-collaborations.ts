import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { ContentFormat, PrismaClient } from '@prisma/client';
import { CollaborationEndingsService } from '../../src/collab/keep/collaboration-endings.service';
import { createOffer } from './create-offer';
import { OTHER, USER_A } from '../support/fake-token-verifier';

// 회고·보관함 시험이 쓰는 "정산까지 끝난 협업". 끝나는 길 자체는 keep-endings 시험이 본다.
// 여기서는 협업을 DB에 바로 만들고 보관함 줄은 서버의 CollaborationEndingsService로 만든다(규칙 그대로).
export const NOON = new Date('2026-11-11T03:00:00.000Z');
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };

export interface SettledStoreCollaboration {
  id: string;
  storeId: string;
  conversationId: string;
  // 크리에이터는 user-a, 사장님은 user-b다(keep-endings 시험과 같다).
  creatorId: string;
  ownerId: string;
}

// 가게 협업을 DB에 바로 만든다: 가게, 크리에이터 프로필, 오퍼, SETTLED 협업, 열린 대화방, 양쪽 보관함 줄.
export async function settledStoreCollaboration(
  app: INestApplication,
  prisma: PrismaClient,
  opts: {
    storeName?: string;
    creatorName?: string;
    // 정산 전(COUNTING)에 멈춘 협업이 필요하면 준다. 끝나지 않은 협업이라 보관함 줄을 만들지 않는다.
    stage?: 'SETTLED' | 'COUNTING';
  } = {},
): Promise<SettledStoreCollaboration> {
  const stage = opts.stage ?? 'SETTLED';
  await prisma.user.create({ data: { id: OTHER, role: 'STORE' } });
  const store = await prisma.store.create({
    data: {
      ownerId: OTHER,
      status: 'PUBLISHED',
      onboardingStep: 'DONE',
      name: opts.storeName ?? '하루 한 컵',
      neighborhood: '성수동',
      ...REGION,
      defaultFormat: 'REELS',
      publishedAt: NOON,
    },
  });
  await prisma.user.upsert({
    where: { id: USER_A },
    update: { role: 'CREATOR' },
    create: { id: USER_A, role: 'CREATOR' },
  });
  await prisma.creatorProfile.upsert({
    where: { userId: USER_A },
    update: {},
    create: {
      userId: USER_A,
      displayName: opts.creatorName ?? '모카',
      ...REGION,
    },
  });
  const columns = {
    format: 'REELS' as ContentFormat,
    voucherName: null,
    voucherValue: null,
    voucherPeople: null,
    fixedCash: 100000,
    viewRatePerThousand: null,
    perViewCap: null,
    usageRights: 'STORE_REPOST_3M' as const,
  };
  const offer = await createOffer(prisma, {
    storeId: store.id,
    creatorId: USER_A,
    ...columns,
    status: 'ACCEPTED',
    expiresAt: new Date(NOON.getTime() + 7 * 24 * 60 * 60 * 1000),
    createdAt: NOON,
    acceptedAt: NOON,
    closedAt: NOON,
  });
  const collaboration = await prisma.collaboration.create({
    data: {
      kind: 'STORE_OFFER',
      stage,
      commissionerId: OTHER,
      creatorId: USER_A,
      offerId: offer.id,
      storeId: store.id,
      terms: { ...columns, pieces: 1 },
      settlementMethod: 'FIXED',
      createdAt: NOON,
      fundedAt: NOON,
    },
  });
  const room = await prisma.conversation.create({
    data: {
      id: randomUUID(),
      collaborationId: collaboration.id,
      status: 'OPEN',
      members: { create: [{ userId: OTHER }, { userId: USER_A }] },
    },
  });
  if (stage === 'SETTLED') {
    await app.get(CollaborationEndingsService).onEnded(collaboration.id);
  }
  return {
    id: collaboration.id,
    storeId: store.id,
    conversationId: room.id,
    creatorId: USER_A,
    ownerId: OTHER,
  };
}

import { createOffer } from '../helpers/create-offer';
import { prisma } from './setup-db';

const OWNER = '77777777-7777-4777-8777-777777777771';
const CREATOR = '77777777-7777-4777-8777-777777777772';

let storeId: string;

beforeEach(async () => {
  await prisma.user.createMany({
    data: [
      { id: OWNER, role: 'STORE' },
      { id: CREATOR, role: 'CREATOR' },
    ],
  });
  storeId = (await prisma.store.create({ data: { ownerId: OWNER } })).id;
});

function sentOffer() {
  return createOffer(prisma, {
    storeId,
    creatorId: CREATOR,
    status: 'SENT',
    expiresAt: new Date('2026-12-08T00:00:00Z'),
  });
}

describe('offer conversations', () => {
  it('allows a conversation that belongs only to an offer', async () => {
    const offer = await sentOffer();
    const room = await prisma.conversation.create({
      data: { offerId: offer.id, status: 'OPEN' },
    });
    expect(room.collaborationId).toBeNull();
    expect(room.offerId).toBe(offer.id);
    const withRoom = await prisma.offer.findUniqueOrThrow({
      where: { id: offer.id },
      include: { conversation: true },
    });
    expect(withRoom.conversation?.id).toBe(room.id);
  });

  it('rejects a conversation with neither a collaboration nor an offer', async () => {
    await expect(
      prisma.conversation.create({ data: { status: 'OPEN' } }),
    ).rejects.toThrow(/conversations_owner/);
  });

  it('allows only one conversation per offer', async () => {
    const offer = await sentOffer();
    await prisma.conversation.create({
      data: { offerId: offer.id, status: 'OPEN' },
    });
    // 아무 오류나 통과하지 않게 유일성 위반(P2002)과 그 칸까지 확인한다.
    await expect(
      prisma.conversation.create({
        data: { offerId: offer.id, status: 'OPEN' },
      }),
    ).rejects.toMatchObject({
      code: 'P2002',
      meta: { target: ['offer_id'] },
    });
  });

  it('accepts OFFER_ENDED as a closed reason and rejects other text', async () => {
    const offer = await sentOffer();
    const room = await prisma.conversation.create({
      data: { offerId: offer.id, status: 'OPEN' },
    });
    const closed = await prisma.conversation.update({
      where: { id: room.id },
      data: { status: 'CLOSED', closedReason: 'OFFER_ENDED' },
    });
    expect(closed.closedReason).toBe('OFFER_ENDED');
    // 예전 값도 그대로 받는다.
    await expect(
      prisma.conversation.update({
        where: { id: room.id },
        data: { closedReason: 'BLOCKED' },
      }),
    ).resolves.toBeDefined();
    // 회원 탈퇴가 닫은 방(Task 25).
    await expect(
      prisma.conversation.update({
        where: { id: room.id },
        data: { closedReason: 'USER_DELETED' },
      }),
    ).resolves.toBeDefined();
    await expect(
      prisma.conversation.update({
        where: { id: room.id },
        data: { closedReason: 'WHATEVER' },
      }),
    ).rejects.toThrow(/conversations_closed_reason/);
  });

  it('ends an offer with the BLOCKED reason and records the seen version', async () => {
    const offer = await sentOffer();
    expect(offer).toMatchObject({ seenVersion: null, seenAt: null });
    const seenAt = new Date('2026-12-02T03:00:00Z');
    const seen = await prisma.offer.update({
      where: { id: offer.id },
      data: { seenVersion: 1, seenAt },
    });
    expect(seen).toMatchObject({ seenVersion: 1, seenAt });
    const ended = await prisma.offer.update({
      where: { id: offer.id },
      data: { status: 'DECLINED', endReason: 'BLOCKED', endedBy: 'CREATOR' },
    });
    expect(ended.endReason).toBe('BLOCKED');
  });

  it('starts every store without the reservation notice', async () => {
    const store = await prisma.store.findUniqueOrThrow({
      where: { id: storeId },
    });
    expect(store.reservationRequired).toBe(false);
  });
});

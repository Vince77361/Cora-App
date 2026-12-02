import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

jest.setTimeout(120000);

const auth = { Authorization: 'Bearer user-a' };

interface SummaryBody {
  role: string;
  roleLabel: string;
  card: { name: string; subtitle: string; photoUrl: string | null };
  instagramHandle: string | null;
  notificationsOn: number;
  payoutAccount: { bankName: string; accountLast4: string } | null;
  keepCount: number;
  keepLabel: string;
}

describe('settings summary', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;

  const summary = () => request(server).get('/me/settings').set(auth);
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;

  async function makeCreator(): Promise<void> {
    await prisma.user.create({ data: { id: USER_A, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: {
        userId: USER_A,
        displayName: '모카',
        contentFocus: '맛집 릴스',
        nationwide: true,
      },
    });
  }
  async function connectInstagram(handle = 'moca_reels'): Promise<void> {
    await prisma.instagramConnection.create({
      data: {
        creatorId: USER_A,
        handle,
        followers: 1200,
        refreshedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
  }
  // 상대(OTHER)와 끝난 협업 n개를 만들고 user-a의 보관함 줄을 단다.
  async function keepEntries(n: number, ownerRole: 'CREATOR' | 'STORE') {
    await prisma.user.upsert({
      where: { id: OTHER },
      update: {},
      create: {
        id: OTHER,
        role: ownerRole === 'CREATOR' ? 'STORE' : 'CREATOR',
      },
    });
    for (let i = 0; i < n; i += 1) {
      const collaboration = await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'SETTLED',
          commissionerId: ownerRole === 'CREATOR' ? OTHER : USER_A,
          creatorId: ownerRole === 'CREATOR' ? USER_A : OTHER,
          terms: {},
          settlementMethod: 'NONE',
          fundedAt: new Date('2026-11-01T00:00:00Z'),
        },
      });
      await prisma.keepEntry.create({
        data: {
          ownerId: USER_A,
          counterpartId: OTHER,
          collaborationId: collaboration.id,
          kind: 'COMPLETED',
          endedAt: new Date('2026-11-05T00:00:00Z'),
        },
      });
    }
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('summarizes a creator with instagram, account, four switches on and three kept advertisers', async () => {
    await makeCreator();
    await connectInstagram();
    await keepEntries(3, 'CREATOR');
    await request(server)
      .put('/payout-account')
      .set(auth)
      .send({
        bankCode: '004',
        accountNumber: '110123455612',
        holderName: '김민지',
      })
      .expect(200);

    const res = await summary().expect(200);
    expect(res.body as SummaryBody).toEqual({
      role: 'CREATOR',
      roleLabel: '크리에이터',
      card: {
        name: '모카',
        subtitle: '크리에이터 · @moca_reels',
        photoUrl: null,
      },
      instagramHandle: 'moca_reels',
      notificationsOn: 4,
      payoutAccount: { bankName: '국민', accountLast4: '5612' },
      keepCount: 3,
      keepLabel: '다시 만나고 싶은 광고주',
    });
    // 계좌 번호 전체는 응답 어디에도 없다.
    expect(JSON.stringify(res.body)).not.toContain('110123455612');
  });

  it('counts the switches saved in the notification settings', async () => {
    await makeCreator();
    await request(server)
      .put('/me/notification-settings')
      .set(auth)
      .send({
        mutualInterest: true,
        offers: false,
        messages: false,
        settlement: true,
        recommendations: true,
        quietHours: 'OFF',
      })
      .expect(200);
    expect(
      ((await summary().expect(200)).body as SummaryBody).notificationsOn,
    ).toBe(3);
  });

  it('summarizes an advertiser without instagram and account rows', async () => {
    await prisma.user.create({ data: { id: USER_A, role: 'STORE' } });
    await prisma.store.create({
      data: {
        ownerId: USER_A,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '한그릇 라멘',
        defaultFormat: 'REELS',
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
    await keepEntries(2, 'STORE');

    const res = await summary().expect(200);
    expect(res.body as SummaryBody).toEqual({
      role: 'STORE',
      roleLabel: '광고주',
      card: { name: '한그릇 라멘', subtitle: '광고주', photoUrl: null },
      instagramHandle: null,
      notificationsOn: 4,
      payoutAccount: null,
      keepCount: 2,
      keepLabel: '다시 만나고 싶은 크리에이터',
    });
  });

  it('falls back to the role name when instagram is not connected', async () => {
    await makeCreator();
    const body = (await summary().expect(200)).body as SummaryBody;
    expect(body.card.subtitle).toBe('크리에이터');
    expect(body.instagramHandle).toBeNull();
  });

  it('returns null payout account when none is registered', async () => {
    await makeCreator();
    const body = (await summary().expect(200)).body as SummaryBody;
    expect(body.payoutAccount).toBeNull();
  });

  it('does not count the keep entries of other people', async () => {
    await makeCreator();
    await prisma.user.create({ data: { id: STRANGER, role: 'STORE' } });
    await keepEntries(1, 'CREATOR');
    const collaboration = await prisma.collaboration.findFirstOrThrow();
    await prisma.keepEntry.create({
      data: {
        ownerId: OTHER,
        counterpartId: USER_A,
        collaborationId: collaboration.id,
        kind: 'COMPLETED',
        endedAt: new Date('2026-11-05T00:00:00Z'),
      },
    });
    expect(((await summary().expect(200)).body as SummaryBody).keepCount).toBe(
      1,
    );
  });

  it('refuses a user without a role', async () => {
    const res = await summary().expect(409);
    expect(codeOf(res)).toBe('CONFLICT');
    expect(messageOf(res)).toBe('역할을 먼저 골라 주세요.');
    await prisma.user.create({ data: { id: USER_A } });
    await summary().expect(409);
  });

  it('requires a signed-in user', async () => {
    await request(server).get('/me/settings').expect(401);
  });
});

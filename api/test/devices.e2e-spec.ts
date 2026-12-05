import { createHash } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { DevicesDeletionParticipant } from '../src/accounts/devices/devices-deletion.participant';
import { MAX_DEVICES_PER_USER } from '../src/accounts/devices/devices.service';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { OTHER, USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const TOKEN = 'fcm:APA91bExampleToken_0123456789';

describe('devices', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;

  const put = (body: Record<string, unknown>, headers = auth) =>
    request(server).put('/devices').set(headers).send(body);
  const del = (token: string, headers = auth) =>
    request(server)
      .delete(`/devices/${encodeURIComponent(token)}`)
      .set(headers);
  const rows = (userId?: string) =>
    prisma.deviceToken.findMany({
      where: userId ? { userId } : {},
      orderBy: { createdAt: 'asc' },
    });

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

  it('registers a device token for the signed-in user', async () => {
    await put({ token: TOKEN, platform: 'IOS' }).expect(204);

    const [row] = await rows();
    expect(row).toMatchObject({
      userId: USER_A,
      token: TOKEN,
      platform: 'IOS',
      tokenHash: createHash('sha256').update(TOKEN).digest('hex'),
    });
  });

  it('registers the same token again without doubling it', async () => {
    await put({ token: TOKEN, platform: 'ANDROID' }).expect(204);
    const [first] = await rows();
    await put({ token: TOKEN, platform: 'IOS' }).expect(204);

    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0].platform).toBe('IOS');
    expect(all[0].lastUsedAt.getTime()).toBeGreaterThanOrEqual(
      first.lastUsedAt.getTime(),
    );
  });

  it('moves a device token to the current user when another user had it', async () => {
    await put({ token: TOKEN, platform: 'IOS' }, auth).expect(204);

    // 같은 기기에서 다른 계정으로 로그인했다.
    await put({ token: TOKEN, platform: 'IOS' }, authB).expect(204);

    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0].userId).toBe(OTHER);
    expect(await rows(USER_A)).toEqual([]);
  });

  it('accepts a token of the longest allowed length', async () => {
    // btree 유일 인덱스의 크기 제한을 넘는 길이도 받는다(해시로 유일성을 건다).
    const long = 'a'.repeat(4096);
    await put({ token: long, platform: 'ANDROID' }).expect(204);
    await put({ token: long, platform: 'ANDROID' }).expect(204);

    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0].token).toBe(long);
  });

  it.each([
    ['an empty token', { token: '', platform: 'IOS' }],
    [
      'a token over 4096 characters',
      { token: 'a'.repeat(4097), platform: 'IOS' },
    ],
    ['a missing token', { platform: 'IOS' }],
    ['an unknown platform', { token: TOKEN, platform: 'WEB' }],
    ['a missing platform', { token: TOKEN }],
    ['a token that is not text', { token: 123, platform: 'IOS' }],
  ])('rejects %s with 400 and stores nothing', async (_name, body) => {
    await put(body).expect(400);

    expect(await rows()).toEqual([]);
  });

  it('requires sign in', async () => {
    await request(server)
      .put('/devices')
      .send({ token: TOKEN, platform: 'IOS' })
      .expect(401);
    await request(server).delete(`/devices/${TOKEN}`).expect(401);
  });

  it('keeps only the latest devices of a user', async () => {
    for (let i = 0; i < MAX_DEVICES_PER_USER + 3; i += 1) {
      await put({ token: `${TOKEN}-${i}`, platform: 'ANDROID' }).expect(204);
    }

    const mine = await rows(USER_A);
    expect(mine).toHaveLength(MAX_DEVICES_PER_USER);
    const tokens = mine.map((r) => r.token);
    expect(tokens).toContain(`${TOKEN}-${MAX_DEVICES_PER_USER + 2}`);
    expect(tokens).not.toContain(`${TOKEN}-0`);
  });

  it('unregisters only the own token and answers 204 when it is missing', async () => {
    await put({ token: TOKEN, platform: 'IOS' }, auth).expect(204);
    await put({ token: `${TOKEN}-b`, platform: 'IOS' }, authB).expect(204);

    // 남의 토큰과 없는 토큰은 아무것도 지우지 않고 204다.
    await del(`${TOKEN}-b`, auth).expect(204);
    await del('never-registered', auth).expect(204);
    expect(await rows()).toHaveLength(2);

    await del(TOKEN, auth).expect(204);
    expect((await rows()).map((r) => r.userId)).toEqual([OTHER]);
  });

  it('removes every device of a user when the account is deleted', async () => {
    await put({ token: TOKEN, platform: 'IOS' }, auth).expect(204);
    await put({ token: `${TOKEN}-2`, platform: 'ANDROID' }, auth).expect(204);
    await put({ token: `${TOKEN}-b`, platform: 'IOS' }, authB).expect(204);

    await app.get(DevicesDeletionParticipant).cleanup(USER_A);
    // 다시 돌아도 같은 결과다.
    await app.get(DevicesDeletionParticipant).cleanup(USER_A);

    expect(await rows(USER_A)).toEqual([]);
    expect(await rows(OTHER)).toHaveLength(1);
    await expect(
      app.get(DevicesDeletionParticipant).blockers(),
    ).resolves.toEqual([]);
  });
});

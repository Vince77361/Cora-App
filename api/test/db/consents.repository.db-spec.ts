import { ConsentsRepository } from '../../src/accounts/consents/consents.repository';
import { prisma } from './setup-db';

const USER = '77777777-7777-4777-8777-777777777771';
const OTHER = '77777777-7777-4777-8777-777777777772';
const AT = new Date('2026-12-06T00:00:00.000Z');

describe('consents repository', () => {
  const repo = new ConsentsRepository(prisma as never);
  const terms = (
    version: string,
    via: 'SIGN_IN_NOTICE' | 'CONSENT_SCREEN' = 'SIGN_IN_NOTICE',
  ) => ({
    kind: 'TERMS' as const,
    version,
    via,
    recordedAt: AT,
  });

  it('creates the user row when consent comes before the first /me', async () => {
    await repo.record(USER, [terms('v1')]);

    expect(await prisma.user.count({ where: { id: USER } })).toBe(1);
    expect(await repo.listForUser(USER)).toEqual([
      { kind: 'TERMS', version: 'v1' },
    ]);
  });

  it('skips a row that already exists instead of failing or doubling it', async () => {
    await repo.record(USER, [terms('v1')]);
    await repo.record(USER, [terms('v1', 'CONSENT_SCREEN'), terms('v2')]);

    const rows = await prisma.userConsent.findMany({
      where: { userId: USER },
      orderBy: { version: 'asc' },
    });
    // 첫 기록은 그대로 두고(고치지 않는다) 새 버전만 더했다.
    expect(rows.map((r) => [r.version, r.via])).toEqual([
      ['v1', 'SIGN_IN_NOTICE'],
      ['v2', 'SIGN_IN_NOTICE'],
    ]);
  });

  it('lists only the rows of the asked user', async () => {
    await repo.record(USER, [terms('v1')]);
    await repo.record(OTHER, [terms('v9')]);

    expect(await repo.listForUser(USER)).toEqual([
      { kind: 'TERMS', version: 'v1' },
    ]);
  });

  it('rejects a consent row for a user that does not exist', async () => {
    await expect(
      prisma.userConsent.create({
        data: {
          userId: USER,
          kind: 'AGE_14',
          version: '1',
          via: 'CONSENT_SCREEN',
          recordedAt: AT,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
});

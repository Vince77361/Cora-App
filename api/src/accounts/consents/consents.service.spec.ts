import { ConfigService } from '@nestjs/config';
import { FakeClock } from '../../../test/support/fake-clock';
import { AppError } from '../../core/common/errors/app-error';
import {
  ConsentRow,
  ConsentsRepository,
  NewConsent,
} from './consents.repository';
import { ConsentsService } from './consents.service';

const USER = '11111111-1111-4111-8111-111111111111';

// 손으로 쓴 메모리 저장소. 조회 횟수를 세어 캐시가 DB를 아끼는지 본다.
class FakeConsentsRepository extends ConsentsRepository {
  rows: Array<ConsentRow & { userId: string; via: string; recordedAt: Date }> =
    [];
  reads = 0;

  constructor() {
    super(null as never);
  }

  listForUser(userId: string): Promise<ConsentRow[]> {
    this.reads += 1;
    return Promise.resolve(this.rows.filter((r) => r.userId === userId));
  }

  record(userId: string, rows: NewConsent[]): Promise<void> {
    for (const row of rows) {
      const dup = this.rows.some(
        (r) =>
          r.userId === userId &&
          r.kind === row.kind &&
          r.version === row.version,
      );
      if (!dup) this.rows.push({ userId, ...row });
    }
    return Promise.resolve();
  }
}

describe('ConsentsService', () => {
  let repo: FakeConsentsRepository;
  let env: Record<string, unknown>;
  let clock: FakeClock;
  let service: ConsentsService;

  beforeEach(() => {
    repo = new FakeConsentsRepository();
    env = { TERMS_VERSION: 'v1', PRIVACY_VERSION: 'p1', REQUIRE_AGE_14: true };
    clock = new FakeClock();
    // ConfigService의 내부 저장소가 아니라 읽는 두 메서드만 흉내 내서 시험이 값을 바꿔 끼울 수 있게 한다.
    const config = {
      get: (key: string) => env[key],
      getOrThrow: (key: string) => {
        if (!(key in env)) throw new Error(key);
        return env[key];
      },
    } as unknown as ConfigService;
    service = new ConsentsService(repo, config, clock);
  });

  const agree = (extra: Record<string, unknown> = {}) =>
    service.record(USER, {
      termsVersion: 'v1',
      privacyVersion: 'p1',
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
      ...extra,
    });

  it('reports FIRST for a user with no consent rows', async () => {
    expect(await service.status(USER)).toEqual({
      consentRequired: true,
      consentReason: 'FIRST',
      ageConfirmationRequired: true,
    });
  });

  it('reports VERSION_CHANGED when only an older version was agreed', async () => {
    await agree();
    env.PRIVACY_VERSION = 'p2';
    expect(await service.status(USER)).toEqual({
      consentRequired: true,
      consentReason: 'VERSION_CHANGED',
      ageConfirmationRequired: false,
    });
  });

  it('does not require the age row when REQUIRE_AGE_14 is off', async () => {
    env.REQUIRE_AGE_14 = false;
    await agree({ ageOver14: undefined });
    expect((await service.status(USER)).consentRequired).toBe(false);
    expect(repo.rows.some((r) => r.kind === 'AGE_14')).toBe(false);
  });

  it('keeps a positive answer in memory and skips the database next time', async () => {
    await agree();
    const readsAfterRecord = repo.reads;
    expect(await service.isSatisfied(USER)).toBe(true);
    expect(await service.isSatisfied(USER)).toBe(true);
    expect(repo.reads).toBe(readsAfterRecord);
  });

  it('asks the database again when a version changes', async () => {
    await agree();
    env.TERMS_VERSION = 'v2';
    const before = repo.reads;
    expect(await service.isSatisfied(USER)).toBe(false);
    expect(repo.reads).toBe(before + 1);
  });

  it('never caches a refusal', async () => {
    expect(await service.isSatisfied(USER)).toBe(false);
    expect(await service.isSatisfied(USER)).toBe(false);
    expect(repo.reads).toBe(2);
    // 다른 서버에서 동의가 기록돼도 바로 열린다.
    repo.rows.push(
      {
        userId: USER,
        kind: 'TERMS',
        version: 'v1',
        via: 'x',
        recordedAt: clock.now(),
      },
      {
        userId: USER,
        kind: 'PRIVACY',
        version: 'p1',
        via: 'x',
        recordedAt: clock.now(),
      },
      {
        userId: USER,
        kind: 'AGE_14',
        version: '1',
        via: 'x',
        recordedAt: clock.now(),
      },
    );
    expect(await service.isSatisfied(USER)).toBe(true);
  });

  it('asks again when REQUIRE_AGE_14 is switched on after a positive answer', async () => {
    env.REQUIRE_AGE_14 = false;
    await agree({ ageOver14: undefined });
    expect(await service.isSatisfied(USER)).toBe(true);
    env.REQUIRE_AGE_14 = true;
    expect(await service.isSatisfied(USER)).toBe(false);
  });

  it('rejects an old version with CONFLICT and records nothing', async () => {
    env.TERMS_VERSION = 'v2';
    await expect(agree()).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'CONSENT_VERSION_MISMATCH' },
    });
    expect(repo.rows).toHaveLength(0);
  });

  it('requires ageOver14 true while the age row is missing', async () => {
    for (const ageOver14 of [undefined, false]) {
      const error: unknown = await agree({ ageOver14 }).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('VALIDATION_FAILED');
    }
    expect(repo.rows).toHaveLength(0);
  });

  it('stamps rows with the injected clock and the given channel', async () => {
    await agree({ via: 'CONSENT_SCREEN' });
    expect(repo.rows.map((r) => [r.kind, r.via, r.recordedAt])).toEqual([
      ['TERMS', 'CONSENT_SCREEN', clock.now()],
      ['PRIVACY', 'CONSENT_SCREEN', clock.now()],
      ['AGE_14', 'CONSENT_SCREEN', clock.now()],
    ]);
  });
});

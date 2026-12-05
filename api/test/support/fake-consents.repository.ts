import {
  ConsentRow,
  ConsentsRepository,
} from '../../src/accounts/consents/consents.repository';

// e2e 기본값: 모든 사용자가 현재 버전의 약관·방침·만 14세 확인에 동의한 것으로 답한다.
// 동의 기록을 DB 행으로 심으면 truncateTestDb로 비우는 시험(beforeEach)마다 사라지고 사용자마다 심어야 해서,
// 동의와 상관없는 시험이 ConsentGuard에 막히지 않도록 읽기만 이 가짜로 바꾼다.
// 동의 자체를 시험하는 파일은 createTestApp(…, { enforceConsent: true })로 진짜 저장소를 쓴다.
export class FakeAllConsentedRepository extends ConsentsRepository {
  constructor() {
    super(null as never);
  }

  listForUser(): Promise<ConsentRow[]> {
    return Promise.resolve([
      { kind: 'TERMS', version: process.env.TERMS_VERSION || 'dev-1' },
      { kind: 'PRIVACY', version: process.env.PRIVACY_VERSION || 'dev-1' },
      { kind: 'AGE_14', version: '1' },
    ]);
  }

  record(): Promise<void> {
    return Promise.reject(
      new Error('동의를 기록하는 시험은 enforceConsent: true로 만들어야 해요.'),
    );
  }
}

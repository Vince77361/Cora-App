import { ConfigService } from '@nestjs/config';
import { SecretBox } from '../common/crypto/secret-box';
import { snsSecretBoxProvider, SNS_SECRET_BOX } from './sns-metrics.module';

function boxFor(values: Record<string, string | undefined>): SecretBox {
  const config = {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
  return snsSecretBoxProvider.useFactory(config);
}

describe('snsSecretBoxProvider', () => {
  const sns = Buffer.alloc(32, 1).toString('base64');
  const payout = Buffer.alloc(32, 2).toString('base64');

  it('provides the SNS_SECRET_BOX token and injects ConfigService', () => {
    expect(snsSecretBoxProvider.provide).toBe(SNS_SECRET_BOX);
    expect(snsSecretBoxProvider.inject).toEqual([ConfigService]);
  });

  it('builds the box from SNS_TOKEN_KEY, not PAYOUT_ACCOUNT_KEY', () => {
    const box = boxFor({ SNS_TOKEN_KEY: sns, PAYOUT_ACCOUNT_KEY: payout });
    expect(box.isConfigured()).toBe(true);
    expect(box.open(box.seal('token'))).toBe('token');
    // 계좌번호 키로 봉한 값은 열리지 않는다: 두 키는 분리돼 있다.
    expect(() => box.open(new SecretBox(payout).seal('token'))).toThrow();
    expect(new SecretBox(sns).open(box.seal('token'))).toBe('token');
  });

  it('is not configured when SNS_TOKEN_KEY is missing, even if PAYOUT_ACCOUNT_KEY is set', () => {
    expect(boxFor({ PAYOUT_ACCOUNT_KEY: payout }).isConfigured()).toBe(false);
    expect(boxFor({ SNS_TOKEN_KEY: '' }).isConfigured()).toBe(false);
  });
});

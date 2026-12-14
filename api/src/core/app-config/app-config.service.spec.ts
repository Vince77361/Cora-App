import { ConfigService } from '@nestjs/config';
import { REWARD_POLICY } from '../common/collaboration-policy';
import { AppConfigService } from './app-config.service';

// 환경 값은 시험에 필요한 만큼만 채운 가짜 ConfigService로 준다.
function serviceWith(values: Record<string, unknown>): AppConfigService {
  const config = {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      if (!(key in values)) throw new Error(`missing ${key}`);
      return values[key];
    },
  } as unknown as ConfigService;
  return new AppConfigService(config);
}

describe('AppConfigService reward ranges', () => {
  const service = serviceWith({
    FEE_RATE_STORE_OFFER: 10,
    FEE_RATE_BID: 10,
    TERMS_VERSION: 't',
    PRIVACY_VERSION: 'p',
  });

  it('exposes the blog click rate range next to the view rate range', () => {
    const { reward } = service.get();
    expect(reward.clickRate).toEqual({
      min: 50,
      max: 1000,
      step: 50,
      default: 200,
    });
    expect(reward.clickRate).toEqual(REWARD_POLICY.blogClickRate);
    expect(reward.viewRate).toEqual(REWARD_POLICY.viewRate);
  });

  it('hands out a copy so a caller cannot change the policy', () => {
    const { reward } = service.get();
    reward.clickRate.max = 1;
    expect(REWARD_POLICY.blogClickRate.max).toBe(1000);
  });
});

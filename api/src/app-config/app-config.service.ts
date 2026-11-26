import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COLLAB_DISCLAIMER_DEFAULT,
  REWARD_POLICY,
} from '../common/collaboration-policy';
import { AppConfigModel } from './dto/app-config.model';

// 앱이 입력 범위와 수수료율을 읽어 가는 값. 범위는 collaboration-policy.ts 한 곳, 수수료율은 환경 값에서 온다.
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService) {}

  get(): AppConfigModel {
    const { fixedCash, voucher } = REWARD_POLICY;
    return {
      reward: {
        viewRate: { ...REWARD_POLICY.viewRate },
        perViewCap: { ...REWARD_POLICY.perViewCap },
        fixedCash: {
          maxByCommissioner: {
            store: fixedCash.maxByCommissioner.STORE,
            brand: fixedCash.maxByCommissioner.BRAND,
          },
          step: fixedCash.step,
          presets: [...fixedCash.presets],
        },
        voucher: {
          defaultName: voucher.defaultName,
          defaultValue: voucher.defaultValue,
          defaultPeople: voucher.defaultPeople,
          maxPeople: voucher.maxPeople,
          minValue: voucher.minValue,
          maxValue: voucher.maxValue,
        },
        usageRightsDefault: REWARD_POLICY.usageRightsDefault,
        countingDays: REWARD_POLICY.countingDays,
      },
      feeRates: {
        storeOffer: this.feeRate('FEE_RATE_STORE_OFFER'),
        bid: this.feeRate('FEE_RATE_BID'),
        brandContract: this.feeRate('FEE_RATE_BRAND_CONTRACT'),
      },
      // 정산 모듈의 스위치와 같은 환경 값을 읽는다(모듈 안쪽을 가져오지 않는다). 읽지 못하면 기본값(켜짐)이다.
      deliveryConfirmationEnabled:
        this.config.get<boolean>('DELIVERY_CONFIRMATION_ENABLED') !== false,
      notices: { collaborationDisclaimer: this.collaborationDisclaimer() },
    };
  }

  // 환경 검증(loadEnv)이 이미 빈 값을 기본 문구로 바꾼다. 그래도 값을 읽지 못하면 빈 줄 대신 기본 문구를 보낸다.
  private collaborationDisclaimer(): string {
    const text = this.config.get<unknown>('COLLAB_DISCLAIMER_TEXT');
    return typeof text === 'string' && text.trim() !== ''
      ? text.trim()
      : COLLAB_DISCLAIMER_DEFAULT;
  }

  // 환경 검증(loadEnv)이 이미 0~100 정수를 보장한다. 그래도 값이 어긋났다면 앱에 거짓 수수료를 보여 주지 않고 던진다.
  private feeRate(
    key: 'FEE_RATE_STORE_OFFER' | 'FEE_RATE_BID' | 'FEE_RATE_BRAND_CONTRACT',
  ): number {
    const rate = Number(this.config.getOrThrow(key));
    if (!Number.isInteger(rate) || rate < 0 || rate > 100) {
      throw new Error(`수수료율이 올바르지 않아요: ${key}=${rate}`);
    }
    return rate;
  }
}

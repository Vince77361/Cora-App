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
        clickRate: { ...REWARD_POLICY.blogClickRate },
        perViewCap: { ...REWARD_POLICY.perViewCap },
        fixedCash: {
          maxByCommissioner: {
            store: fixedCash.maxByCommissioner.STORE,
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
      },
      // 정산 모듈의 스위치와 같은 환경 값을 읽는다(모듈 안쪽을 가져오지 않는다). 읽지 못하면 기본값(켜짐)이다.
      deliveryConfirmationEnabled:
        this.config.get<boolean>('DELIVERY_CONFIRMATION_ENABLED') !== false,
      notices: { collaborationDisclaimer: this.collaborationDisclaimer() },
      // 동의 모듈과 같은 환경 값을 읽는다(모듈 안쪽을 가져오지 않는다). 환경 검증이 값을 보장한다.
      termsVersion: this.config.getOrThrow<string>('TERMS_VERSION'),
      privacyVersion: this.config.getOrThrow<string>('PRIVACY_VERSION'),
      requireAge14: this.config.get<boolean>('REQUIRE_AGE_14') !== false,
      // 환경 검증이 모양을 보장한다. 비어 있으면 null(강제 업데이트 없음)이다.
      minAppVersion: this.optionalText('MIN_APP_VERSION'),
      storeUrls: {
        ios: this.optionalText('APP_STORE_URL'),
        android: this.optionalText('PLAY_STORE_URL'),
      },
    };
  }

  // 값이 없거나 공백뿐이면 null이다. 앱에 빈 문자열을 보내지 않는다(빈 값을 "아주 낮은 버전"이나 "빈 주소"로 읽지 않게).
  private optionalText(
    key: 'MIN_APP_VERSION' | 'APP_STORE_URL' | 'PLAY_STORE_URL',
  ): string | null {
    const value = this.config.get<unknown>(key);
    return typeof value === 'string' && value.trim() !== ''
      ? value.trim()
      : null;
  }

  // 환경 검증(loadEnv)이 이미 빈 값을 기본 문구로 바꾼다. 그래도 값을 읽지 못하면 빈 줄 대신 기본 문구를 보낸다.
  private collaborationDisclaimer(): string {
    const text = this.config.get<unknown>('COLLAB_DISCLAIMER_TEXT');
    return typeof text === 'string' && text.trim() !== ''
      ? text.trim()
      : COLLAB_DISCLAIMER_DEFAULT;
  }

  // 환경 검증(loadEnv)이 이미 0~100 정수를 보장한다. 그래도 값이 어긋났다면 앱에 거짓 수수료를 보여 주지 않고 던진다.
  private feeRate(key: 'FEE_RATE_STORE_OFFER' | 'FEE_RATE_BID'): number {
    const rate = Number(this.config.getOrThrow(key));
    if (!Number.isInteger(rate) || rate < 0 || rate > 100) {
      throw new Error(`수수료율이 올바르지 않아요: ${key}=${rate}`);
    }
    return rate;
  }
}

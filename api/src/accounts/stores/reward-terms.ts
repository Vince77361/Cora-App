import { ContentFormat, Prisma, UsageRights } from '@prisma/client';
import { REWARD_POLICY } from '../../core/common/collaboration-policy';
import { countUnitOf } from '../../core/common/count-unit';
import { AppError } from '../../core/common/errors/app-error';
import { josa } from '../../core/common/josa';
import {
  isSnsPlatformOpen,
  platformOfFormat,
  viaSnsMetrics,
} from '../../core/integrations/platform-metrics';
import { OfferTermsModel } from './dto/offer-terms.model';

// 보상의 세 요소(식사권, 고정 현금, 조회수 수당)를 한 모양으로 다루는 순수 함수 모음.
// 최대 현금 부담·지급 방식 같은 파생 값은 여기서만 만든다.
// 협업의 조건 사본을 읽는 곳도 readTerms 하나다(옛 모양의 사본은 fromLegacyTerms로 읽는다).

export type RewardInput = {
  voucher?: {
    name?: string | null;
    value?: number | null;
    people?: number | null;
  } | null;
  fixedCash?: number;
  perView?: { ratePerThousand?: number; cap?: number } | null;
};

export type RewardTerms = {
  voucherName: string | null;
  voucherValue: number | null;
  voucherPeople: number | null;
  fixedCash: number;
  viewRatePerThousand: number | null;
  perViewCap: number | null;
};

export type RewardSettlementMethod =
  'NONE' | 'FIXED' | 'PER_VIEW' | 'FIXED_AND_PER_VIEW';

// 범위와 단위를 함께 본다. 소수나 음수는 단위 검사에서 같이 걸린다.
function assertRange(
  label: string,
  value: number,
  range: { min: number; max: number; step: number },
): void {
  if (
    !Number.isInteger(value) ||
    value < range.min ||
    value > range.max ||
    value % range.step !== 0
  ) {
    throw new AppError(
      'VALIDATION_FAILED',
      `${josa(label, '은/는')} ${range.min.toLocaleString('ko-KR')}원부터 ${range.max.toLocaleString('ko-KR')}원까지 ${range.step.toLocaleString('ko-KR')}원 단위로 정해 주세요.`,
    );
  }
}

export function buildReward(
  input: RewardInput,
  opts: {
    format: ContentFormat;
    commissioner?: 'STORE';
    // format은 기본값이 어느 형식의 것인지(세는 단위)를 알려 준다. 없으면 조회수로 본다.
    defaults?: Partial<RewardTerms> & { format?: ContentFormat | null };
    // SNS_PLATFORMS_ENABLED로 열린 플랫폼. 기본은 빈 목록(닫힘)이라 호출부가 넘기기 전까지 새 형식의 조회수 수당은 막힌다.
    openPlatforms?: readonly string[];
  },
): RewardTerms {
  const commissioner = opts.commissioner ?? 'STORE';
  const defaults = opts.defaults ?? {};
  const fixedCash = input.fixedCash ?? 0;
  const hasVoucher = !!input.voucher;
  const hasPerView = !!input.perView;

  // 블로그 글은 조회수 대신 추적 링크 클릭 수로 센다. 같은 수당 틀을 쓰되 단가 범위만 클릭 단가다.
  const unit = countUnitOf(opts.format);
  // 연결해 조회수를 읽을 수 없는(게이트가 닫힌) 새 길 플랫폼의 형식에는 조회수 수당을 걸 수 없다.
  // 인스타그램도 3단계에서 새 길로 옮겨 게이트를 본다(운영에서 INSTAGRAM을 빼면 릴스 조회수 수당을 만들 수 없다).
  // 쇼츠는 옛 길이라 게이트를 보지 않는다.
  if (hasPerView) {
    const platform = platformOfFormat(opts.format);
    if (
      platform !== null &&
      viaSnsMetrics(platform) &&
      !isSnsPlatformOpen(platform, opts.openPlatforms ?? [])
    ) {
      throw new AppError(
        'VALIDATION_FAILED',
        '아직 조회수 수당을 쓸 수 없는 형식이에요.',
      );
    }
  }
  if (!hasVoucher && fixedCash === 0 && !hasPerView) {
    throw new AppError('VALIDATION_FAILED', '보상을 하나 이상 정해 주세요.');
  }

  // 0은 "없음"이라 범위(최솟값 0)로 본다.
  assertRange('고정 현금', fixedCash, {
    min: 0,
    max: REWARD_POLICY.fixedCash.maxByCommissioner[commissioner],
    step: REWARD_POLICY.fixedCash.step,
  });

  let voucherName: string | null = null;
  let voucherValue: number | null = null;
  let voucherPeople: number | null = null;
  if (input.voucher) {
    const v = input.voucher;
    const policy = REWARD_POLICY.voucher;
    voucherName = v.name?.trim() || defaults.voucherName || policy.defaultName;
    voucherValue = v.value ?? defaults.voucherValue ?? policy.defaultValue;
    voucherPeople = v.people ?? defaults.voucherPeople ?? policy.defaultPeople;
    if (
      !Number.isInteger(voucherValue) ||
      voucherValue < policy.minValue ||
      voucherValue > policy.maxValue
    ) {
      throw new AppError(
        'VALIDATION_FAILED',
        `식사권 금액은 ${policy.minValue.toLocaleString('ko-KR')}원부터 ${policy.maxValue.toLocaleString('ko-KR')}원까지 정해 주세요.`,
      );
    }
    if (
      !Number.isInteger(voucherPeople) ||
      voucherPeople < 1 ||
      voucherPeople > policy.maxPeople
    ) {
      throw new AppError(
        'VALIDATION_FAILED',
        `식사권 인원은 1명부터 ${policy.maxPeople}명까지 정해 주세요.`,
      );
    }
  }

  let viewRatePerThousand: number | null = null;
  let perViewCap: number | null = null;
  if (input.perView) {
    // 빈 값은 가게의 모집 조건 → 정책 기본값 순으로 채운다.
    const rateRange =
      unit === 'CLICK' ? REWARD_POLICY.blogClickRate : REWARD_POLICY.viewRate;
    // 기본 단가는 기본값의 형식이 이 오퍼와 같은 단위일 때만 쓴다. 영상의 1,000회당 단가가 블로그의 클릭 단가로(또는 반대로)
    // 새어 들어가면 아무도 고르지 않은 값이 저장된다. 형식이 없는 기본값은 조회수로 본다.
    // 같은 단위면 이전처럼 그대로 쓰고, 범위 밖이면 아래 검사가 막는다.
    const defaultUnit = countUnitOf(defaults.format ?? 'SHORTS');
    viewRatePerThousand =
      input.perView.ratePerThousand ??
      (defaultUnit === unit ? defaults.viewRatePerThousand : null) ??
      rateRange.default;
    perViewCap =
      input.perView.cap ??
      defaults.perViewCap ??
      REWARD_POLICY.perViewCap.default;
    assertRange(
      unit === 'CLICK' ? '클릭 단가' : '조회수 단가',
      viewRatePerThousand,
      rateRange,
    );
    assertRange('조회수 수당 상한', perViewCap, REWARD_POLICY.perViewCap);
  }

  return {
    voucherName,
    voucherValue,
    voucherPeople,
    fixedCash,
    viewRatePerThousand,
    perViewCap,
  };
}

// 최대 현금 부담 = 고정 현금 + 조회수 수당 상한. 결제 금액과 에스크로는 이 값에서 나온다.
export function maxCashBurden(
  r: Pick<RewardTerms, 'fixedCash' | 'perViewCap'>,
): number {
  return r.fixedCash + (r.perViewCap ?? 0);
}

// 보상 요소(식사권, 고정 현금, 조회수 수당)가 하나라도 있는가. 공개 조건이 쓴다.
export function hasAnyRewardElement(
  r: Pick<RewardTerms, 'voucherName' | 'fixedCash' | 'perViewCap'>,
): boolean {
  return r.voucherName !== null || r.fixedCash > 0 || r.perViewCap !== null;
}

export function hasViewPay(r: Pick<RewardTerms, 'perViewCap'>): boolean {
  return r.perViewCap !== null;
}

export function settlementMethodOfReward(
  r: Pick<RewardTerms, 'fixedCash' | 'perViewCap'>,
): RewardSettlementMethod {
  const fixed = r.fixedCash > 0;
  const view = hasViewPay(r);
  if (fixed && view) return 'FIXED_AND_PER_VIEW';
  if (fixed) return 'FIXED';
  if (view) return 'PER_VIEW';
  return 'NONE';
}

// 이미 결제된 옛 협업의 금액은 바뀌지 않는다: 단가만 1,000회당으로 옮기고(10 → 10000)
// 범위 검사는 하지 않는다. 옛 단가 10000은 새 범위(1000~5000)를 벗어난다.
// 옛 보상 종류. Prisma enum(RewardType)은 지워졌고, 이미 저장된 옛 사본을 읽을 때만 쓴다.
export type LegacyRewardType = 'VOUCHER' | 'PER_VIEW' | 'BOTH';

// 옛 2번 계획의 식사권 기본 이름. 이름에서 인원(2명)을 알 수 있는 것은 이것뿐이다.
const LEGACY_DEFAULT_VOUCHER_NAME = '2인 식사권';

export function fromLegacyTerms(t: {
  rewardType: LegacyRewardType;
  voucherName: string | null;
  voucherValue: number | null;
  perViewAmount: number | null;
  perViewCap: number | null;
}): RewardTerms {
  const hasVoucher = t.rewardType === 'VOUCHER' || t.rewardType === 'BOTH';
  const hasPerView = t.rewardType === 'PER_VIEW' || t.rewardType === 'BOTH';
  const isDefaultName = t.voucherName === LEGACY_DEFAULT_VOUCHER_NAME;
  return {
    voucherName: hasVoucher
      ? isDefaultName
        ? REWARD_POLICY.voucher.defaultName
        : t.voucherName
      : null,
    voucherValue: hasVoucher ? t.voucherValue : null,
    // 옛 이름에서 인원을 알 수 있는 것은 기본 이름뿐이다.
    voucherPeople: hasVoucher && isDefaultName ? 2 : null,
    fixedCash: 0,
    viewRatePerThousand:
      hasPerView && t.perViewAmount !== null ? t.perViewAmount * 1000 : null,
    perViewCap: hasPerView ? t.perViewCap : null,
  };
}

// 오퍼와 가게 기본 조건이 같이 쓰는 조건 모양: 보상 세 요소에 형식, 편 수, 사용권, 계산 값 둘을 붙인다.
export function termsModelOf(
  format: ContentFormat,
  reward: RewardTerms,
  usageRights: UsageRights,
): OfferTermsModel {
  return {
    format,
    // 세는 단위는 형식에서 나온다(블로그는 클릭). 저장하지 않고 읽을 때마다 계산한다.
    countUnit: countUnitOf(format),
    // 오퍼는 지금 한 편짜리다(편 수를 고르는 화면이 없다).
    pieces: 1,
    ...reward,
    usageRights,
    maxCashBurden: maxCashBurden(reward),
    settlementMethod: settlementMethodOfReward(reward),
  };
}

// 가게의 기본 조건(저장된 열). 오퍼의 빈 값을 채울 때 정책 기본값보다 먼저 쓴다.
// format은 빠른 입찰(buildBidTerms)만 읽는다: 보통 오퍼는 형식을 입력으로 받는다.
export type RewardDefaults = Partial<RewardTerms> & {
  usageRights?: UsageRights;
  format?: ContentFormat | null;
};

export function defaultsOfStore(store: {
  defaultFormat?: ContentFormat | null;
  defaultVoucherName: string | null;
  defaultVoucherValue: number | null;
  defaultVoucherPeople: number | null;
  defaultViewRatePerThousand: number | null;
  defaultPerViewCap: number | null;
  defaultUsageRights: UsageRights;
}): RewardDefaults {
  return {
    format: store.defaultFormat,
    voucherName: store.defaultVoucherName,
    voucherValue: store.defaultVoucherValue,
    voucherPeople: store.defaultVoucherPeople,
    viewRatePerThousand: store.defaultViewRatePerThousand,
    perViewCap: store.defaultPerViewCap,
    usageRights: store.defaultUsageRights,
  };
}

// 입력을 저장·표시용 조건으로 정리한다. 가게 기본 조건과 오퍼가 같은 규칙을 쓴다.
export function buildTerms(
  input: {
    format: ContentFormat;
    reward: RewardInput;
    usageRights?: UsageRights;
  },
  defaults: RewardDefaults = {},
  gate?: { openPlatforms: readonly string[] },
): OfferTermsModel {
  const reward = buildReward(input.reward, {
    format: input.format,
    defaults,
    openPlatforms: gate?.openPlatforms,
  });
  return termsModelOf(
    input.format,
    reward,
    input.usageRights ??
      defaults.usageRights ??
      REWARD_POLICY.usageRightsDefault,
  );
}

// 빠른 입찰의 조건(입찰 설계 2장, B1·B2·B5). 광고주의 모집 조건에서 보상만 "조회수 수당, 상한 = 입찰 금액"으로 바꾼다.
// - 형식: 기본 형식. 블로그는 조회수를 셀 수 없어 조회수 수당을 켤 수 없으므로 릴스로 바꾼다. 기본 형식이 없으면 릴스다.
// - 식사권: 기본값 그대로(돈이 아니라 예산에 세지 않는다). 고정 현금은 0원이다.
// - 단가: 기본 1,000회당 단가(없으면 정책 기본값). 상한: 입찰 금액. 사용권: 기본값.
// 납품일은 조건이 아니라 오퍼 판본의 칸이라 여기서 다루지 않는다(입찰은 날짜 없이 결제 후 14일 규칙).
export function buildBidTerms(
  defaults: RewardDefaults,
  amount: number,
  gate?: { openPlatforms: readonly string[] },
): OfferTermsModel {
  const format: ContentFormat =
    !defaults.format || defaults.format === 'BLOG' ? 'REELS' : defaults.format;
  const reward = buildReward(
    {
      voucher: defaults.voucherName
        ? {
            name: defaults.voucherName,
            value: defaults.voucherValue,
            people: defaults.voucherPeople,
          }
        : null,
      fixedCash: 0,
      perView: {
        ratePerThousand: defaults.viewRatePerThousand ?? undefined,
        cap: amount,
      },
    },
    { format, openPlatforms: gate?.openPlatforms },
  );
  return termsModelOf(
    format,
    reward,
    defaults.usageRights ?? REWARD_POLICY.usageRightsDefault,
  );
}

// 협업에 저장하는 조건 사본. 계산 값(최대 현금 부담, 정산 방식)은 넣지 않고 읽을 때 계산한다.
// 오퍼에서 수락된 협업은 수락된 판본의 번호(version)를 함께 넣는다. 가게의 기본 조건처럼 판본이 없으면 넣지 않는다.
// 합의 납품일('YYYY-MM-DD')은 날짜가 있을 때만 넣는다. 비어 있으면 옛 사본과 같은 모양이라 읽는 곳이 14일 규칙으로 읽는다.
export function copyOfTerms(
  terms: OfferTermsModel,
  version?: number,
  deliveryDueDate?: string | null,
): Prisma.InputJsonObject {
  return {
    ...(version === undefined ? {} : { version }),
    ...(deliveryDueDate ? { deliveryDueDate } : {}),
    format: terms.format,
    pieces: terms.pieces,
    voucherName: terms.voucherName,
    voucherValue: terms.voucherValue,
    voucherPeople: terms.voucherPeople,
    fixedCash: terms.fixedCash,
    viewRatePerThousand: terms.viewRatePerThousand,
    perViewCap: terms.perViewCap,
    usageRights: terms.usageRights,
  };
}

// 협업의 조건 사본에 남은 합의 납품일. 날짜가 없는 사본(옛 협업, 날짜 없이 합의한 판본)은 null이다.
// readTerms의 결과(조건 모양)에 섞지 않고 따로 읽는다: 조건은 응답에 그대로 나가고, 날짜는 제출 기한 계산이 쓴다.
export function readDeliveryDueDate(json: unknown): string | null {
  if (typeof json !== 'object' || json === null) return null;
  const value = (json as Record<string, unknown>).deliveryDueDate;
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null;
}

const LEGACY_REWARD_TYPES: readonly string[] = ['VOUCHER', 'PER_VIEW', 'BOTH'];

// 협업의 조건 사본을 읽는 한 곳이다. 형식이 없으면 데이터가 어긋난 것이라 던진다.
// 이미 결제된 옛 협업의 금액은 바뀌지 않아야 하므로 범위는 검사하지 않는다.
// 옛 모양(rewardType, perViewAmount가 있는 사본)은 이전이 빠뜨린 줄이 있어도 금액이 맞게 fromLegacyTerms로 읽는다.
export function readTerms(json: unknown): OfferTermsModel {
  const t = (typeof json === 'object' && json !== null ? json : {}) as Record<
    string,
    unknown
  >;
  const format = (Object.values(ContentFormat) as unknown[]).includes(t.format)
    ? (t.format as ContentFormat)
    : null;
  if (!format) throw new Error('협업의 조건에 콘텐츠 형식이 없어요.');
  const text = (v: unknown) => (typeof v === 'string' ? v : null);
  const int = (v: unknown) =>
    typeof v === 'number' && Number.isInteger(v) ? v : null;

  if ('rewardType' in t || 'perViewAmount' in t) {
    const perViewAmount = int(t.perViewAmount);
    const rewardType: LegacyRewardType =
      typeof t.rewardType === 'string' &&
      LEGACY_REWARD_TYPES.includes(t.rewardType)
        ? (t.rewardType as LegacyRewardType)
        : // 종류 키가 없으면 남은 값으로 짐작한다.
          perViewAmount !== null
          ? text(t.voucherName) !== null
            ? 'BOTH'
            : 'PER_VIEW'
          : 'VOUCHER';
    return termsModelOf(
      format,
      fromLegacyTerms({
        rewardType,
        voucherName: text(t.voucherName),
        voucherValue: int(t.voucherValue),
        perViewAmount,
        perViewCap: int(t.perViewCap),
      }),
      'NONE',
    );
  }
  const usageRights = (Object.values(UsageRights) as unknown[]).includes(
    t.usageRights,
  )
    ? (t.usageRights as UsageRights)
    : 'NONE';
  return termsModelOf(
    format,
    {
      voucherName: text(t.voucherName),
      voucherValue: int(t.voucherValue),
      voucherPeople: int(t.voucherPeople),
      fixedCash: int(t.fixedCash) ?? 0,
      viewRatePerThousand: int(t.viewRatePerThousand),
      perViewCap: int(t.perViewCap),
    },
    usageRights,
  );
}

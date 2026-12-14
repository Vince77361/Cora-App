import '../../../core/count_unit.dart';
import '../../offer_terms/domain/offer_terms.dart';

/// 고를 수 있는 값의 범위(최소, 최대, 눈금, 기본). 서버의 `REWARD_POLICY`를 `GET /config`로 받은 것이다.
class StepRange {
  const StepRange({
    required this.min,
    required this.max,
    required this.step,
    required this.defaultValue,
  });

  final int min;
  final int max;
  final int step;
  final int defaultValue;

  /// 고를 수 있는 값을 작은 것부터. 눈금마다 하나씩이다.
  List<int> get values => [for (var v = min; v <= max; v += step) v];

  bool contains(int value) =>
      value >= min && value <= max && (value - min) % step == 0;
}

/// 고정 현금의 범위. 최대는 가게 오퍼의 값이다(서버의 브랜드 최대는 읽지 않는다).
class FixedCashLimits {
  const FixedCashLimits({
    required this.storeMax,
    required this.step,
    required this.presets,
  });

  final int storeMax;
  final int step;

  /// 빠른 선택 알약(`없음`, `3만 원`…). 0이 `없음`이다.
  final List<int> presets;
}

/// 제공 혜택(식사권)의 기본값.
class VoucherDefaults {
  const VoucherDefaults({
    required this.name,
    required this.value,
    required this.people,
    required this.maxPeople,
    required this.minValue,
    required this.maxValue,
  });

  final String name;
  final int value;
  final int people;
  final int maxPeople;

  /// 식사권 금액의 범위(원). 서버가 정한 값이라 앱에 상수로 적지 않는다.
  final int minValue;
  final int maxValue;
}

/// 보상을 고를 때 쓰는 범위와 기본값.
class RewardLimits {
  const RewardLimits({
    required this.viewRate,
    required this.clickRate,
    required this.perViewCap,
    required this.fixedCash,
    required this.voucher,
    required this.usageRightsDefault,
    required this.countingDays,
  });

  /// 조회수 수당 단가(1,000회당 원).
  final StepRange viewRate;

  /// 블로그 글의 클릭 수당 단가(1클릭당 원).
  final StepRange clickRate;

  /// 수당 상한(원). 조회수와 클릭이 같다.
  final StepRange perViewCap;
  final FixedCashLimits fixedCash;
  final VoucherDefaults voucher;
  final UsageRights usageRightsDefault;

  /// 게시 뒤 조회수를 재는 기간(일).
  final int countingDays;

  /// 단위에 맞는 단가 범위.
  StepRange rateRangeOf(CountUnit unit) => switch (unit) {
    CountUnit.view => viewRate,
    CountUnit.click => clickRate,
  };
}

/// 수수료율(%). 최대 현금 부담에 곱해 이용료를 미리 보여 줄 때 쓴다.
class FeeRates {
  const FeeRates({required this.storeOffer, required this.bid});

  final int storeOffer;
  final int bid;
}

/// 업데이트 화면의 버튼이 여는 스토어 주소. 서버가 정하지 않았거나 https가 아니면 null이고, 그 플랫폼은 단추 없이 안내만 보인다.
class StoreUrls {
  const StoreUrls({this.ios, this.android});

  final Uri? ios;
  final Uri? android;
}

/// 서버가 내려 주는 범위와 수수료율. 앱에 숫자를 따로 적지 않고 여기서 읽는다.
class ServerConfig {
  const ServerConfig({
    required this.reward,
    required this.feeRates,
    this.deliveryConfirmationEnabled = true,
    this.collaborationDisclaimer = '',
    this.termsVersion = '',
    this.privacyVersion = '',
    this.requireAge14 = true,
    this.minAppVersion,
    this.storeUrls = const StoreUrls(),
  });

  final RewardLimits reward;
  final FeeRates feeRates;

  /// 납품 확인(사장님이 올라온 콘텐츠를 확인해야 지급)을 켜 두었는가. 서버가 끄면 사장님 진행 화면이 확인 상자를
  /// 그리지 않는다. 읽기 전에는 켜진 것으로 본다(확인 행이 있는 협업은 서버가 이미 기다리고 있다).
  final bool deliveryConfirmationEnabled;

  /// 협업 면책 한 줄(설계 2026-11-25 7.1, Ruling R16). F2·제안 상세(수락 위)·A8(결제 위)이 서버 문구를 그대로 보인다.
  /// 법 문구라 빌드 없이 바꿀 수 있게 서버가 내려 준다. 비어 있으면 화면이 줄을 숨긴다.
  final String collaborationDisclaimer;

  /// 이용약관·개인정보 처리방침의 현재 버전 이름(서버 `TERMS_VERSION`·`PRIVACY_VERSION`). 동의를 기록할 때 그대로 보낸다.
  final String termsVersion;
  final String privacyVersion;

  /// 가입 때 만 14세 이상 확인을 받는가(서버 `REQUIRE_AGE_14`).
  final bool requireAge14;

  /// 서버가 지원하는 최소 앱 버전(`x.y.z`). 앱이 이보다 낮으면 업데이트 안내 화면만 보인다. 정하지 않았으면 null(강제 없음).
  final String? minAppVersion;
  final StoreUrls storeUrls;

  /// 가게가 모집 조건을 아직 정하지 않았을 때 F1이 시작하는 값: 릴스, 기본 식사권, 고정 현금 없음,
  /// 기본 단가와 상한의 조회수 수당, 기본 사용권.
  OfferTerms get defaultTerms => OfferTerms(
    format: ContentFormat.reels,
    reward: Reward(
      voucher: Voucher(
        name: reward.voucher.name,
        value: reward.voucher.value,
        people: reward.voucher.people,
      ),
      viewPay: ViewPay(
        ratePerThousand: reward.viewRate.defaultValue,
        cap: reward.perViewCap.defaultValue,
      ),
    ),
    usageRights: reward.usageRightsDefault,
  );
}

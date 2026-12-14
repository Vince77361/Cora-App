import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/count_unit.dart';
import '../../../server_config/domain/server_config.dart';
import '../../../server_config/presentation/viewmodels/server_config_view_model.dart';
import '../../../store_onboarding/domain/my_store.dart';
import '../../../store_onboarding/presentation/viewmodels/my_store_view_model.dart';
import '../../domain/offer_terms.dart';
import '../../domain/proposal_draft.dart';

/// 고르는 중인 조건. F1(보상·예산 설정)과 F2(보내기 전 검토)가 같은 대상이면 같은 값을 본다.
///
/// 처음 값은 가게의 모집 조건이고, 아직 없으면 서버 설정의 기본값이다. 화면을 모두 떠나면 고르던 값도
/// 버린다. 값은 입력할 때마다 바뀌고, 서버에는 보내는 화면이 따로 보낸다.
final proposalDraftViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<ProposalDraftViewModel, OfferTerms, ProposalTarget>(
      ProposalDraftViewModel.new,
      retry: (_, _) => null,
    );

class ProposalDraftViewModel extends AsyncNotifier<OfferTerms> {
  ProposalDraftViewModel(this._target);

  final ProposalTarget _target;

  /// 요소를 껐다 켜도 고른 값이 남도록 마지막 값을 든다(수당의 단가·상한, 식사권, 고정 현금).
  /// 단가는 단위마다 따로 든다: 조회수(1,000회당)와 클릭(1회당)은 숫자의 뜻이 달라 서로 옮길 수 없다.
  Voucher? _lastVoucher;
  int _lastFixedCash = 0;
  int? _lastCap;
  final _lastRate = <CountUnit, int>{};

  /// 서버 설정. 한 번도 켠 적 없는 요소를 켤 때의 기본값(식사권, 단위별 단가, 상한)을 여기서 읽는다.
  ServerConfig? _config;
  Reward _defaults = const Reward();

  @override
  Future<OfferTerms> build() async {
    final config = await ref.watch(serverConfigViewModelProvider.future);
    // 가게 사장님이 만드는 모집 조건과 오퍼만 가게의 모집 조건에서 시작한다. 가게를 읽지 못해도 기본값으로 연다.
    // 처음 값만 필요해서 한 번만 읽는다. 지켜보면 고르는 동안 가게가 새로 읽힐 때마다 초안이 처음 값으로
    // 되돌아간다(오퍼 보내기에서 F1을 고치고 돌아오면 고친 값이 사라진다).
    MyStore? store;
    if (_target is RecruitTarget || _target is NewOfferTarget) {
      try {
        store = await ref.read(myStoreViewModelProvider.future);
      } on Object {
        store = null;
      }
    }
    _config = config;
    _defaults = config.defaultTerms.reward;
    _lastVoucher = _defaults.voucher;
    // 크리에이터의 역제안은 가게의 모집 조건에서, 사장님이 고쳐서 다시 보내는 판본은 그 제안의 최신 판본 조건에서,
    // 끝난 협업의 크리에이터에게 다시 보내는 오퍼는 지난 협업의 조건에서 시작한다(바꾼 만큼이 다음 판본이다).
    final target = _target;
    final given = switch (target) {
      CounterTarget(:final start) => start,
      ReplyTarget(:final start) => start,
      NewOfferTarget(:final start) => start,
      _ => null,
    };
    var start = given ?? store?.defaultTerms ?? config.defaultTerms;
    // 끝난 협업의 조건으로 다시 보내는 새 오퍼는 지난 납품일을 이어받지 않는다(이미 지난 날짜일 수 있다).
    // 다음 판본(사장님의 답, 크리에이터의 역제안)은 앞 판본의 날짜에서 시작한다.
    if (target is NewOfferTarget) start = start.withDeliveryDueDate(null);
    _remember(start);
    return start;
  }

  OfferTerms? get _terms => state.value;

  void _remember(OfferTerms terms) {
    final reward = terms.reward;
    _lastVoucher = reward.voucher ?? _lastVoucher;
    final viewPay = reward.viewPay;
    if (viewPay != null) {
      _lastRate[terms.countUnit] = viewPay.ratePerThousand;
      _lastCap = viewPay.cap;
    }
    if (reward.fixedCash > 0) _lastFixedCash = reward.fixedCash;
  }

  void _set(OfferTerms terms) {
    _remember(terms);
    state = AsyncData(terms);
  }

  /// [unit]으로 수당을 켤 때의 값: 그 단위에서 마지막으로 고른 단가(없으면 서버 설정의 기본 단가)와
  /// 마지막 상한(없으면 서버 설정의 기본 상한).
  ViewPay _viewPayFor(CountUnit unit) {
    final limits = _config!.reward;
    return ViewPay(
      ratePerThousand: _lastRate[unit] ?? limits.rateRangeOf(unit).defaultValue,
      cap: _lastCap ?? limits.perViewCap.defaultValue,
    );
  }

  /// 빠른 조합을 고를 때 쓰는 값: 지금 보상의 요소를 우선하고, 없으면 마지막으로 고른 값, 그것도 없으면
  /// 서버 설정의 기본값으로 세 요소를 모두 채운다.
  Reward get presetBase {
    final terms = _terms;
    final reward = terms?.reward ?? const Reward();
    return Reward(
      voucher: reward.voucher ?? _lastVoucher ?? _defaults.voucher,
      fixedCash: reward.fixedCash > 0 ? reward.fixedCash : _lastFixedCash,
      viewPay:
          reward.viewPay ?? _viewPayFor(terms?.countUnit ?? CountUnit.view),
    );
  }

  /// 콘텐츠 형식을 바꾼다. 블로그 글은 조회수를 클릭으로 세므로, 수당이 켜져 있으면 세는 단위가 바뀌는
  /// 형식으로 옮길 때 단가를 새 단위의 마지막 값(없으면 서버 설정의 기본 단가)으로 바꾼다. 상한은 그대로다.
  /// 수당이 꺼져 있으면 꺼진 채로 둔다.
  void setFormat(ContentFormat format) {
    final terms = _terms;
    if (terms == null) return;
    var reward = terms.reward;
    final unit = terms.copyWith(format: format).countUnit;
    final current = reward.viewPay;
    if (current != null && unit != terms.countUnit) {
      reward = reward.withViewPay(_viewPayFor(unit).copyWith(cap: current.cap));
    }
    _set(terms.copyWith(format: format, reward: reward));
  }

  /// 빠른 조합 하나를 고른다. 조합에 없는 요소는 끄고, 값은 [presetBase]에서 가져온다.
  void pickPreset(RewardPreset preset) {
    final terms = _terms;
    if (terms == null) return;
    _set(terms.copyWith(reward: applyPreset(presetBase, preset)));
  }

  /// 제공 혜택을 바꾼다. null이면 `혜택 없음`이다.
  void setVoucher(Voucher? voucher) {
    final terms = _terms;
    if (terms == null) return;
    _set(terms.copyWith(reward: terms.reward.withVoucher(voucher)));
  }

  void setFixedCash(int amount) {
    final terms = _terms;
    if (terms == null) return;
    _set(terms.copyWith(reward: terms.reward.withFixedCash(amount)));
  }

  /// 수당(조회수 또는 클릭)을 켜고 끈다. 켜면 지금 단위에서 마지막으로 고른 값이다.
  void setViewPayEnabled(bool enabled) {
    final terms = _terms;
    if (terms == null) return;
    _set(
      terms.copyWith(
        reward: terms.reward.withViewPay(
          enabled ? _viewPayFor(terms.countUnit) : null,
        ),
      ),
    );
  }

  void setRate(int rate) =>
      _changeViewPay((viewPay) => viewPay.copyWith(ratePerThousand: rate));

  void setCap(int cap) =>
      _changeViewPay((viewPay) => viewPay.copyWith(cap: cap));

  void _changeViewPay(ViewPay Function(ViewPay) change) {
    final terms = _terms;
    final current = terms?.reward.viewPay;
    if (terms == null || current == null) return;
    _set(terms.copyWith(reward: terms.reward.withViewPay(change(current))));
  }

  void setUsageRights(UsageRights rights) {
    final terms = _terms;
    if (terms == null) return;
    _set(terms.copyWith(usageRights: rights));
  }

  /// 합의 납품일을 정한다. null이면 `결제 후 14일 안`으로 돌아간다.
  void setDeliveryDueDate(DateTime? date) {
    final terms = _terms;
    if (terms == null) return;
    _set(terms.withDeliveryDueDate(date));
  }
}

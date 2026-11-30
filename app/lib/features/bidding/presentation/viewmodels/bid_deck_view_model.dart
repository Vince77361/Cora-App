import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/bid_budget.dart';
import '../../domain/bid_candidate.dart';
import '../../domain/bid_repository.dart';
import '../../domain/bid_text.dart';

/// 빠른 입찰(B4). 인자는 맨 앞에 둘 크리에이터(`?first=`, 결과의 다시 입찰)다. 화면을 떠나면 버린다.
final bidDeckViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<BidDeckViewModel, BidDeckState, String?>(
      BidDeckViewModel.new,
      retry: (_, _) => null,
    );

/// 입찰 한 번의 결과.
enum BidOutcome {
  /// 보냈다. 카드는 덱에서 빠졌다.
  placed,

  /// 남은 예산이 모자라다(보내기 전 확인 또는 서버 409). 카드는 남고 예산을 다시 읽었다.
  budgetShort,

  /// 그 밖의 실패. 카드는 남는다. 서버 문구가 있으면 [BidDeckViewModel.lastFailureMessage]에 있다.
  failed,
}

class BidDeckState {
  const BidDeckState({
    required this.budget,
    required this.cards,
    required this.amount,
    this.placing = false,
    this.sawAny = false,
  });

  final BidBudget budget;

  /// 아직 넘기지도 입찰하지도 않은 카드. 맨 앞이 덱 맨 위다.
  final List<BidCandidate> cards;

  /// 고른 입찰 금액(원).
  final int amount;

  /// 입찰을 보내고 서버 답을 기다리는 중.
  final bool placing;

  /// 이 화면에서 카드를 한 장이라도 받은 적이 있다. 빈 덱이 `다 봄`인지 `처음부터 없음`인지 가른다.
  final bool sawAny;

  /// 이번 주 예산을 아직 정하지 않았다. 화면이 예산 화면부터 연다.
  bool get needsBudget => !budget.isSet;

  /// 고른 금액이 남은 예산보다 크다. `입찰하기`가 꺼지고 오른쪽으로 밀어도 카드가 돌아온다.
  bool get short => amount > (budget.remaining ?? 0);

  BidDeckState copyWith({
    BidBudget? budget,
    List<BidCandidate>? cards,
    int? amount,
    bool? placing,
    bool? sawAny,
  }) => BidDeckState(
    budget: budget ?? this.budget,
    cards: cards ?? this.cards,
    amount: amount ?? this.amount,
    placing: placing ?? this.placing,
    sawAny: sawAny ?? this.sawAny,
  );
}

class BidDeckViewModel extends AsyncNotifier<BidDeckState> {
  BidDeckViewModel(this.first);

  final String? first;

  BidRepository get _repo => ref.read(bidRepositoryProvider);

  /// 이 화면에서 받은 적 있는 크리에이터. 더 받을 때 이미 있거나 넘긴(저장이 아직 안 끝났을 수 있다) 사람을 뺀다.
  final _known = <String>{};
  bool _refilling = false;

  /// 더 받았는데 새 사람이 없었다. 이번 화면에서는 더 묻지 않는다.
  bool _exhausted = false;

  String? _lastFailureMessage;

  /// 마지막 [BidOutcome.failed]의 서버 문구(409). 없으면 화면이 기본 문구를 쓴다.
  String? get lastFailureMessage => _lastFailureMessage;

  @override
  Future<BidDeckState> build() async {
    final (budget, cards) = await (
      _repo.fetchBudget(),
      _repo.fetchCandidates(first: first),
    ).wait;
    _known.addAll(cards.map((c) => c.creatorId));
    return BidDeckState(
      budget: budget,
      cards: cards,
      amount: defaultAmount(budget.remaining),
      sawAny: cards.isNotEmpty,
    );
  }

  /// 금액 칩을 고른다.
  void pickAmount(int amount) {
    final current = state.value;
    if (current == null || current.placing) return;
    state = AsyncData(current.copyWith(amount: amount));
  }

  /// 예산을 다시 읽는다(예산 화면에서 돌아온 뒤). 예산이 없다가 생겼으면 처음 금액도 새로 고른다.
  Future<void> reloadBudget() async {
    final budget = await _repo.fetchBudget();
    // 기다리는 사이 화면이 닫혀 이 뷰모델이 버려졌으면 상태에 손대지 않는다(riverpod이 던진다).
    if (!ref.mounted) return;
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(
        budget: budget,
        amount: current.needsBudget ? defaultAmount(budget.remaining) : null,
      ),
    );
  }

  /// [card]를 넘긴다. 카드는 바로 빠지고 저장은 기다리지 않는다. 저장에 실패해도 다음 주까지 다시 나오는
  /// 것뿐이라 알리지 않는다(설계 Ruling B11).
  void pass(BidCandidate card) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(cards: [...current.cards.where((c) => c != card)]),
    );
    unawaited(_repo.pass(card.creatorId).catchError((Object _) {}));
    _maybeRefill();
  }

  /// [card]에 입찰한다. 서버 답을 기다리고, 보냈을 때만 카드를 뺀다. 예산 409면 카드를 남기고 예산을 다시 읽는다.
  ///
  /// [amount]는 넘기기를 시작할 때 화면에 보이던 금액이다. 카드가 날아가는 동안 칩이 바뀌어도 사용자가 본 금액으로
  /// 보내려고 받는다. 없으면 지금 고른 금액이다.
  Future<BidOutcome> bid(BidCandidate card, {int? amount}) async {
    final current = state.value;
    if (current == null || current.placing) return BidOutcome.failed;
    final bidAmount = amount ?? current.amount;
    if (bidAmount > (current.budget.remaining ?? 0)) {
      return BidOutcome.budgetShort;
    }
    _lastFailureMessage = null;
    state = AsyncData(current.copyWith(placing: true));
    try {
      await _repo.place(card.creatorId, bidAmount);
    } on BudgetExceededException catch (e) {
      final budget = await _freshBudget(remaining: e.remaining);
      if (budget == null) return BidOutcome.budgetShort;
      _settle((s) => s.copyWith(budget: budget, placing: false));
      return BidOutcome.budgetShort;
    } on BudgetMissingException {
      // 그사이 주가 바뀌었다. 예산이 없는 상태로 두면 화면이 예산 화면을 연다.
      _settle(
        (s) => s.copyWith(
          budget: BidBudget(
            weekStart: s.budget.weekStart,
            amount: null,
            used: 0,
            remaining: null,
            sentCount: 0,
          ),
          placing: false,
        ),
      );
      return BidOutcome.failed;
    } on BidFailure catch (e) {
      _lastFailureMessage = e.message;
      _settle((s) => s.copyWith(placing: false));
      return BidOutcome.failed;
    }
    if (!ref.mounted) return BidOutcome.placed;
    _settle(
      (s) => s.copyWith(
        budget: s.budget.afterBid(bidAmount),
        cards: [...s.cards.where((c) => c != card)],
        placing: false,
      ),
    );
    _maybeRefill();
    return BidOutcome.placed;
  }

  /// 서버 답을 기다린 뒤에 상태를 바꾼다. 그사이 화면이 닫혀 뷰모델이 버려졌으면 아무것도 하지 않는다.
  void _settle(BidDeckState Function(BidDeckState) change) {
    if (!ref.mounted) return;
    final current = state.value;
    if (current == null) return;
    state = AsyncData(change(current));
  }

  /// 409 뒤의 예산. 다시 읽지 못하면 서버가 409에 실어 보낸 남은 예산으로 맞춘다. 화면이 닫혔으면 null이다.
  Future<BidBudget?> _freshBudget({required int remaining}) async {
    if (!ref.mounted) return null;
    try {
      final fresh = await _repo.fetchBudget();
      return ref.mounted ? fresh : null;
    } on BidFailure {
      if (!ref.mounted) return null;
      final b = state.value!.budget;
      return BidBudget(
        weekStart: b.weekStart,
        amount: b.amount,
        used: b.amount == null ? b.used : b.amount! - remaining,
        remaining: remaining,
        sentCount: b.sentCount,
      );
    }
  }

  /// 남은 카드가 [BidRules.refillAt]장 이하면 후보를 더 받는다(기다리지 않는다).
  void _maybeRefill() {
    final current = state.value;
    if (current == null || _refilling || _exhausted) return;
    if (current.cards.length > BidRules.refillAt) return;
    _refilling = true;
    unawaited(_refill());
  }

  Future<void> _refill() async {
    try {
      final more = await _repo.fetchCandidates();
      if (!ref.mounted) return;
      final fresh = [
        for (final c in more)
          if (_known.add(c.creatorId)) c,
      ];
      if (fresh.isEmpty) {
        _exhausted = true;
        return;
      }
      _settle((s) => s.copyWith(cards: [...s.cards, ...fresh], sawAny: true));
    } on BidFailure {
      // 더 받지 못해도 남은 카드는 그대로 넘길 수 있다. 다음 넘김 때 다시 묻는다.
    } finally {
      _refilling = false;
    }
  }
}

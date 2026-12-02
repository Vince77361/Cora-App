import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/bid_budget.dart';
import '../../domain/bid_repository.dart';

/// 주간 예산 화면. 화면을 떠나면 버리고 다시 열 때 이번 주 예산을 새로 읽는다.
final bidBudgetViewModelProvider =
    AsyncNotifierProvider.autoDispose<BidBudgetViewModel, BidBudget>(
      BidBudgetViewModel.new,
      retry: (_, _) => null,
    );

class BidBudgetViewModel extends AsyncNotifier<BidBudget> {
  BidRepository get _repo => ref.read(bidRepositoryProvider);

  @override
  Future<BidBudget> build() => _repo.fetchBudget();

  /// 이번 주 예산을 [amount]원으로 정한다. 실패하면 [BidFailure]를 그대로 던지고 지금 값은 둔다(화면이 문구를 보인다).
  Future<BidBudget> save(int amount) async {
    final saved = await _repo.setBudget(amount);
    // 저장을 기다리는 동안 화면을 떠나 버려졌으면 서버 저장은 끝난 일이라 state만 건드리지 않는다.
    if (ref.mounted) state = AsyncData(saved);
    return saved;
  }
}

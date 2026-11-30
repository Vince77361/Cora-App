import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'bid_budget.dart';
import 'bid_candidate.dart';
import 'bid_result.dart';

/// 빠른 입찰이 서버와 주고받는 포트.
abstract class BidRepository {
  /// 이번 주 예산. 실패하면 [BidFailure].
  Future<BidBudget> fetchBudget();

  /// 이번 주 예산을 [amount]원으로 정한다. 이미 쓴 금액보다 적으면 서버 문구를 담은 [BidFailure].
  Future<BidBudget> setBudget(int amount);

  /// 이번 주 입찰 후보(최대 20명). [first]가 후보면 맨 앞에 온다(결과의 다시 입찰). 실패하면 [BidFailure].
  Future<List<BidCandidate>> fetchCandidates({String? first});

  /// [creatorId]를 이번 주 후보에서 넘긴다. 실패하면 [BidFailure].
  Future<void> pass(String creatorId);

  /// [creatorId]에게 [amount]원 입찰을 보낸다. 남은 예산을 넘으면 [BudgetExceededException], 예산이 없으면
  /// [BudgetMissingException], 그 밖의 실패는 [BidFailure].
  Future<void> place(String creatorId, int amount);

  /// 이번 주 입찰 결과. 실패하면 [BidFailure].
  Future<BidResults> fetchResults();
}

/// 남은 예산을 넘는 입찰이다(409 `BUDGET_EXCEEDED`). [remaining]은 서버가 센 남은 예산이다.
class BudgetExceededException implements Exception {
  const BudgetExceededException(this.remaining);

  final int remaining;

  @override
  String toString() => 'BudgetExceededException(remaining: $remaining)';
}

/// 이번 주 예산을 아직 정하지 않았다(409 `BUDGET_MISSING`).
class BudgetMissingException implements Exception {
  const BudgetMissingException();

  @override
  String toString() => 'BudgetMissingException';
}

/// 서버와 주고받지 못했다. [message]는 화면에 그대로 보여 줄 서버 문구(409)이고, 없으면 화면이 기본 문구를 쓴다.
class BidFailure implements Exception {
  const BidFailure({this.message});

  final String? message;

  // message는 사용자 문구라 로그에 남기지 않는다.
  @override
  String toString() => 'BidFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final bidRepositoryProvider = Provider<BidRepository>(
  (ref) => throw UnimplementedError('bidRepositoryProvider must be overridden'),
);

/// 이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.
class BidBudget {
  const BidBudget({
    required this.weekStart,
    required this.amount,
    required this.used,
    required this.remaining,
    required this.sentCount,
  });

  /// 이번 주가 시작하는 한국 날짜(월요일).
  final DateTime weekStart;

  /// 이번 주 예산(원). 아직 정하지 않았으면 null이고, 그러면 입찰하기 전에 예산 화면부터 연다.
  final int? amount;

  /// 이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원).
  final int used;

  /// 남은 예산(원). 예산이 없으면 null.
  final int? remaining;

  /// 이번 주에 보낸 입찰의 수(상태와 상관없이). B4 머리 `입찰 {n}건`이다.
  final int sentCount;

  bool get isSet => amount != null;

  /// [bid]원을 입찰한 뒤의 예산. 서버를 다시 읽지 않고 화면을 바로 맞추려고 쓴다(서버가 같은 계산을 한다).
  BidBudget afterBid(int bid) => BidBudget(
    weekStart: weekStart,
    amount: amount,
    used: used + bid,
    remaining: remaining == null
        ? null
        : (remaining! - bid).clamp(0, remaining!),
    sentCount: sentCount + 1,
  );
}

/// 입찰과 주간 예산의 정해진 값(설계 2장, 서버 `bid-rules.ts`와 같다).
abstract final class BidRules {
  /// 입찰 금액 셋(원). 칩 `3만 원`·`5만 원`·`10만 원`이다.
  static const amounts = [30000, 50000, 100000];

  /// 처음 고르는 금액(`5만 원`).
  static const preferredAmount = 50000;

  /// 주간 예산 빠른 선택(원).
  static const budgetPresets = [100000, 300000, 500000];

  /// 직접 입력할 수 있는 주간 예산의 범위와 단위(원).
  static const budgetMin = 30000;
  static const budgetMax = 10000000;
  static const budgetStep = 10000;

  /// 남은 카드가 이만큼이면 후보를 더 받는다.
  static const refillAt = 3;

  static bool isValidBudget(int amount) =>
      amount >= budgetMin && amount <= budgetMax && amount % budgetStep == 0;
}

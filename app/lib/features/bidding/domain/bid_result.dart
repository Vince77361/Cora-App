import '../../offers/domain/offer_view.dart';

/// 이번 주에 보낸 입찰 한 건(B7의 줄). 화면은 Task 7이 만든다.
class BidResult {
  const BidResult({
    required this.offerId,
    required this.creatorId,
    required this.creatorName,
    required this.amount,
    required this.view,
    required this.paid,
    required this.sentAt,
    required this.respondDueAt,
    this.creatorPhotoUrl,
    this.collaborationId,
  });

  final String offerId;
  final String creatorId;
  final String creatorName;
  final String? creatorPhotoUrl;

  /// 입찰 금액(원).
  final int amount;

  /// 광고주에게 보이는 상태. 거절은 되돌리기 30초가 지나야 [OfferView.declined]다.
  final OfferView view;

  /// 수락된 협업의 결제가 승인됐는지.
  final bool paid;

  /// 수락돼 만들어진 협업. 수락 전이면 null.
  final String? collaborationId;
  final DateTime sentAt;
  final DateTime respondDueAt;
}

/// 결과 숫자 세 칸(`수락`·`대기`·`거절`).
class BidResultCounts {
  const BidResultCounts({
    required this.accepted,
    required this.waiting,
    required this.declined,
  });

  final int accepted;
  final int waiting;
  final int declined;
}

/// 이번 주 입찰 결과(B7).
class BidResults {
  const BidResults({
    required this.weekStart,
    required this.budget,
    required this.used,
    required this.counts,
    required this.bids,
  });

  final DateTime weekStart;

  /// 이번 주 예산(원). 아직 정하지 않았으면 null.
  final int? budget;
  final int used;
  final BidResultCounts counts;

  /// 최근에 보낸 순.
  final List<BidResult> bids;
}

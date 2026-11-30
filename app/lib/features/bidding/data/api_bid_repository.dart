import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../offers/domain/offer_view.dart';
import '../../store_onboarding/domain/my_store.dart' show IndustryCategory;
import '../domain/bid_budget.dart';
import '../domain/bid_candidate.dart';
import '../domain/bid_repository.dart';
import '../domain/bid_result.dart';

/// 생성된 API 클라이언트(`cora_api`)로 빠른 입찰을 주고받는다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiBidRepository implements BidRepository {
  ApiBidRepository(api.ApiClient client) : _bids = api.BidsApi(client);

  final api.BidsApi _bids;

  @override
  Future<BidBudget> fetchBudget() => _guard(() async {
    final m = await _bids.getBidBudget();
    if (m == null) throw const BidFailure();
    return _budget(m);
  });

  @override
  Future<BidBudget> setBudget(int amount) => _guard(() async {
    final m = await _bids.setBidBudget(api.SetBidBudgetDto(amount: amount));
    if (m == null) throw const BidFailure();
    return _budget(m);
  });

  @override
  Future<List<BidCandidate>> fetchCandidates({String? first}) =>
      _guard(() async {
        final rows = await _bids.listBidCandidates(first: first);
        if (rows == null) throw const BidFailure();
        return [for (final m in rows) _candidate(m)];
      });

  @override
  Future<void> pass(String creatorId) => _guard(
    () => _bids.passBidCandidate(api.PassBidDto(creatorId: creatorId)),
  );

  // 보낸 오퍼 본문(SentOfferModel)은 쓰지 않는다. 화면은 예산을 스스로 줄이고 결과는 B7이 다시 읽는다.
  @override
  Future<void> place(String creatorId, int amount) => _guard(
    () => _bids.placeBid(api.PlaceBidDto(creatorId: creatorId, amount: amount)),
  );

  @override
  Future<BidResults> fetchResults() => _guard(() async {
    final m = await _bids.listBidResults();
    if (m == null) throw const BidFailure();
    return BidResults(
      weekStart: m.weekStart,
      budget: m.budget,
      used: m.used,
      counts: BidResultCounts(
        accepted: m.counts.accepted,
        waiting: m.counts.waiting,
        declined: m.counts.declined,
      ),
      bids: [
        for (final b in m.bids)
          BidResult(
            offerId: b.offerId,
            creatorId: b.creator.userId,
            creatorName: b.creator.displayName,
            creatorPhotoUrl: b.creator.photoUrl,
            amount: b.amount,
            view: _view(b.view),
            paid: b.paid,
            collaborationId: b.collaborationId,
            sentAt: b.sentAt,
            respondDueAt: b.respondDueAt,
          ),
      ],
    );
  });

  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on BidFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      if (e.isBudgetExceeded) throw BudgetExceededException(e.remaining ?? 0);
      if (e.isBudgetMissing) throw const BudgetMissingException();
      // 409의 서버 문구는 화면에 그대로 보인다(예: 이미 쓴 금액보다 적은 예산, 열린 오퍼가 있는 크리에이터).
      throw BidFailure(message: e.isConflict ? e.message : null);
    }
  }

  static BidBudget _budget(api.BidBudgetModel m) => BidBudget(
    weekStart: m.weekStart,
    amount: m.amount,
    used: m.used,
    remaining: m.remaining,
    sentCount: m.sentCount,
  );

  static BidCandidate _candidate(api.BidCandidateModel m) => BidCandidate(
    creatorId: m.creatorId,
    displayName: m.displayName,
    coverUrl: m.coverUrl,
    coverKind: m.coverKind == api.FeaturedPostKind.VIDEO
        ? BidCoverKind.video
        : BidCoverKind.photo,
    field: m.field == null ? null : _industries[m.field],
    contentFocus: m.contentFocus,
    followers: m.followers,
    expectedViews: switch (m.expectedViews) {
      final ev? => ExpectedViews(
        min: ev.min,
        max: ev.max,
        estimated: ev.estimated,
      ),
      null => null,
    },
    otherSido: m.otherSido,
  );

  static OfferView _view(api.OfferView v) => switch (v) {
    api.OfferView.ACCEPTED => OfferView.accepted,
    api.OfferView.DECLINED => OfferView.declined,
    api.OfferView.EXPIRED => OfferView.expired,
    api.OfferView.CANCELLED => OfferView.cancelled,
    _ => OfferView.waiting,
  };
}

// 기능끼리 서로의 data 파일을 가져오지 않으므로 principles·store_onboarding과 같은 표를 여기에도 둔다.
const _industries = <api.IndustryCategory, IndustryCategory>{
  api.IndustryCategory.FOOD_CAFE: IndustryCategory.foodCafe,
  api.IndustryCategory.BEAUTY: IndustryCategory.beauty,
  api.IndustryCategory.FASHION: IndustryCategory.fashion,
  api.IndustryCategory.ACCESSORY: IndustryCategory.accessory,
  api.IndustryCategory.LIVING: IndustryCategory.living,
  api.IndustryCategory.GROCERY: IndustryCategory.grocery,
  api.IndustryCategory.DIGITAL: IndustryCategory.digital,
  api.IndustryCategory.HEALTH: IndustryCategory.health,
  api.IndustryCategory.OTHER: IndustryCategory.other,
  api.IndustryCategory.ALCOHOL: IndustryCategory.alcohol,
  api.IndustryCategory.GAMBLING: IndustryCategory.gambling,
  api.IndustryCategory.LOAN: IndustryCategory.loan,
  api.IndustryCategory.DIET_SUPPLEMENT: IndustryCategory.dietSupplement,
};

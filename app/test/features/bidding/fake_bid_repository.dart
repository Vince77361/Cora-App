import 'dart:async';

import 'package:cora/features/bidding/domain/bid_budget.dart';
import 'package:cora/features/bidding/domain/bid_candidate.dart';
import 'package:cora/features/bidding/domain/bid_repository.dart';
import 'package:cora/features/bidding/domain/bid_result.dart';
import 'package:cora/features/offers/domain/offer_view.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart'
    show IndustryCategory;

/// 이번 주 예산. 기본은 캔버스 B4의 `총 500,000원`에 18만 원을 쓴 주(입찰 2건)다.
BidBudget bidBudget({int? amount = 500000, int used = 180000, int sent = 2}) =>
    BidBudget(
      weekStart: DateTime.utc(2026, 11, 30),
      amount: amount,
      used: used,
      remaining: amount == null ? null : (amount - used).clamp(0, amount),
      sentCount: sent,
    );

/// 입찰 후보 한 명. 기본은 캔버스 B4 첫 카드 `민의 옷장 기록`(코디 릴스, 팔로워 2,100명, 8천 – 1.2만 회)이다.
BidCandidate bidCandidate(
  String id, {
  String name = '민의 옷장 기록',
  IndustryCategory? field,
  String? contentFocus = '코디',
  int? followers = 2100,
  ExpectedViews? views = const ExpectedViews(
    min: 8000,
    max: 12000,
    estimated: false,
  ),
  BidCoverKind kind = BidCoverKind.video,
  String? otherSido,
}) => BidCandidate(
  creatorId: id,
  displayName: name,
  coverUrl: 'https://example.test/$id.jpg',
  coverKind: kind,
  field: field,
  contentFocus: contentFocus,
  followers: followers,
  expectedViews: views,
  otherSido: otherSido,
);

/// 보낸 입찰 한 건(B7 줄). 기본은 캔버스 B7 둘째 줄 `민의 옷장 기록`의 5만 원 대기다.
BidResult bidResult(
  String creatorId, {
  String name = '민의 옷장 기록',
  int amount = 50000,
  OfferView view = OfferView.waiting,
  bool paid = false,
  String? collaborationId,
  DateTime? respondDueAt,
  DateTime? sentAt,
}) => BidResult(
  offerId: 'o-$creatorId',
  creatorId: creatorId,
  creatorName: name,
  creatorPhotoUrl: 'https://example.test/$creatorId.jpg',
  amount: amount,
  view: view,
  paid: paid,
  collaborationId: collaborationId,
  sentAt: sentAt ?? DateTime.utc(2026, 11, 30, 3),
  respondDueAt: respondDueAt ?? DateTime.utc(2026, 12, 2, 3),
);

/// 이번 주 결과. 기본은 캔버스 B7의 `180,000원` / `500,000원`이다.
BidResults bidResults({
  int? budget = 500000,
  int used = 180000,
  BidResultCounts counts = const BidResultCounts(
    accepted: 0,
    waiting: 0,
    declined: 0,
  ),
  List<BidResult> bids = const [],
}) => BidResults(
  weekStart: DateTime.utc(2026, 11, 30),
  budget: budget,
  used: used,
  counts: counts,
  bids: bids,
);

/// 손으로 쓴 가짜 입찰 저장소. 서버의 예산 확인(409)과 후보 더 받기를 흉내 낸다.
class FakeBidRepository implements BidRepository {
  FakeBidRepository({
    BidBudget? budget,
    List<BidCandidate>? candidates,
    List<List<BidCandidate>>? morePages,
  }) : budget = budget ?? bidBudget(),
       candidates = candidates ?? [bidCandidate('c1')],
       morePages = morePages ?? [];

  BidBudget budget;

  /// 첫 [fetchCandidates]가 주는 목록.
  List<BidCandidate> candidates;

  /// 두 번째부터 [fetchCandidates]가 차례로 주는 목록. 다 쓰면 빈 목록이다.
  List<List<BidCandidate>> morePages;

  int fetchBudgetCalls = 0;
  int fetchCandidatesCalls = 0;
  final firsts = <String?>[];
  final placed = <(String, int)>[];
  final passed = <String>[];
  final budgetSets = <int>[];

  /// 설정하면 [place]가 `BudgetExceededException(이 값)`을 던지고, 그 뒤 [budget]은 [afterConflict]가 된다.
  int? exceedWith;
  BidBudget? afterConflict;

  /// true이면 [place]가 예산 없음(409 `BUDGET_MISSING`)으로 막힌다.
  bool missingOnPlace = false;

  /// true이면 [place]가 연결 실패로 끝난다.
  bool failPlace = false;

  /// 설정하면 [setBudget]이 이 서버 문구로 실패한다(예: 이미 쓴 금액보다 적은 예산).
  String? setBudgetError;

  /// [fetchResults]가 주는 결과. 비우면 [budget]으로 만든 빈 결과다.
  BidResults? results;

  /// true이면 [fetchResults]가 연결 실패로 끝난다.
  bool failResults = false;
  int fetchResultsCalls = 0;

  /// 설정하면 [setBudget]이 이 Future가 끝날 때까지 기다린다(저장 중에 화면을 떠나는 경우를 보려고).
  Completer<void>? setBudgetGate;

  /// 설정하면 [place]가 이 Future가 끝날 때까지 기다린다(서버 응답을 기다리는 동안을 보려고).
  Completer<void>? placeGate;

  /// 설정하면 두 번째부터의 [fetchCandidates](더 받기)가 이 Future가 끝날 때까지 기다린다.
  Completer<void>? refillGate;

  @override
  Future<BidBudget> fetchBudget() async {
    fetchBudgetCalls++;
    return budget;
  }

  @override
  Future<BidBudget> setBudget(int amount) async {
    if (setBudgetGate != null) await setBudgetGate!.future;
    if (setBudgetError != null) throw BidFailure(message: setBudgetError);
    budgetSets.add(amount);
    budget = BidBudget(
      weekStart: budget.weekStart,
      amount: amount,
      used: budget.used,
      remaining: (amount - budget.used).clamp(0, amount),
      sentCount: budget.sentCount,
    );
    return budget;
  }

  @override
  Future<List<BidCandidate>> fetchCandidates({String? first}) async {
    fetchCandidatesCalls++;
    firsts.add(first);
    if (fetchCandidatesCalls == 1) return List.of(candidates);
    if (refillGate != null) await refillGate!.future;
    if (morePages.isEmpty) return const [];
    return morePages.removeAt(0);
  }

  @override
  Future<void> pass(String creatorId) async {
    passed.add(creatorId);
  }

  @override
  Future<void> place(String creatorId, int amount) async {
    if (placeGate != null) await placeGate!.future;
    if (failPlace) throw const BidFailure();
    if (missingOnPlace) throw const BudgetMissingException();
    final exceed = exceedWith;
    if (exceed != null) {
      if (afterConflict != null) budget = afterConflict!;
      throw BudgetExceededException(exceed);
    }
    placed.add((creatorId, amount));
    final total = budget.amount!;
    budget = BidBudget(
      weekStart: budget.weekStart,
      amount: total,
      used: budget.used + amount,
      remaining: total - budget.used - amount,
      sentCount: budget.sentCount + 1,
    );
  }

  @override
  Future<BidResults> fetchResults() async {
    fetchResultsCalls++;
    if (failResults) throw const BidFailure();
    return results ??
        BidResults(
          weekStart: budget.weekStart,
          budget: budget.amount,
          used: budget.used,
          counts: const BidResultCounts(accepted: 0, waiting: 0, declined: 0),
          bids: const [],
        );
  }
}

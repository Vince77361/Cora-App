import 'dart:async';

import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/discovery/domain/pass_reason.dart';
import 'package:cora/features/principles/domain/principles.dart' show FeeBand;
import 'package:cora/features/store_browse/domain/store_summary.dart';

import '../store_browse/fake_store_browse_repository.dart' show ramenStore;

/// 손으로 쓴 가짜 발견 저장소. 오늘 목록과 결정, 되돌리기를 흉내 낸다.
class FakeDiscoveryRepository implements DiscoveryRepository {
  FakeDiscoveryRepository({List<StoreCard>? campaignCards, int? campaignTotal})
    : campaignCards = campaignCards ?? [],
      campaignTotal = campaignTotal ?? (campaignCards?.length ?? 0);

  /// 서버가 주는 크리에이터용(08) 아직 결정하지 않은 가게 카드와 오늘 전체 수.
  List<StoreCard> campaignCards;
  int campaignTotal;

  int campaignFetchCalls = 0;
  bool failCampaignFetch = false;

  /// 둘러보기(9A)의 카드와 실패, 읽은 횟수.
  List<PreviewCard> previewCards = [];
  bool failPreview = false;
  int previewFetchCalls = 0;

  bool failDecide = false;

  /// 이 대상의 결정만 실패한다(짝의 둘째 가게만 실패하는 경우를 보려고).
  final failDecideOn = <DiscoveryTarget>{};

  /// true이면 [decide]가 [heldDecides]의 Completer가 끝날 때까지 답하지 않는다(저장이 미뤄진 동안을
  /// 보려고). 오류로 끝내면 그 저장이 실패한다.
  bool holdDecides = false;
  final heldDecides = <Completer<void>>[];

  /// 서버에 닿은 호출의 순서(`decide`, `undoLast`). 답을 기다리기 전에 남긴다.
  final calls = <String>[];
  bool failSetReason = false;
  bool failUndo = false;

  /// 이 대상에 관심을 보내면 서로 관심이 된다(협업 id는 `collab-<대상>`).
  final matchOn = <String>{};

  /// true이면 [undoLast]가 되돌릴 것이 없다고 답한다(null).
  bool nothingToUndo = false;

  final decisions =
      <({DiscoveryTarget target, SwipeOutcome outcome, String? note})>[];
  final reasons = <({DiscoveryTarget target, PassReason reason})>[];
  int undoCalls = 0;

  @override
  Future<({int total, List<StoreCard> cards})> fetchCampaignCards() async {
    campaignFetchCalls++;
    if (failCampaignFetch) throw const DiscoveryFailure();
    // 결정한 카드는 서버 목록에서 빠진다.
    final decided = {for (final d in decisions) d.target};
    return (
      total: campaignTotal,
      cards: [
        for (final c in campaignCards)
          if (!decided.contains(c.target)) c,
      ],
    );
  }

  @override
  Future<DecisionResult> decide(
    DiscoveryTarget target,
    SwipeOutcome outcome, {
    String? note,
  }) async {
    calls.add('decide');
    if (holdDecides) {
      final held = Completer<void>();
      heldDecides.add(held);
      await held.future;
    }
    if (failDecide || failDecideOn.contains(target)) {
      throw const DiscoveryFailure();
    }
    decisions.add((target: target, outcome: outcome, note: note));
    final matched = outcome == SwipeOutcome.like && matchOn.contains(target.id);
    return DecisionResult(
      matched: matched,
      collaborationId: matched ? 'collab-${target.id}' : null,
    );
  }

  @override
  Future<List<PreviewCard>> fetchPreviewCards() async {
    previewFetchCalls++;
    if (failPreview) throw const DiscoveryFailure();
    return previewCards;
  }

  @override
  Future<void> setPassReason(DiscoveryTarget target, PassReason reason) async {
    if (failSetReason) throw const DiscoveryFailure();
    reasons.add((target: target, reason: reason));
  }

  @override
  Future<DiscoveryTarget?> undoLast() async {
    calls.add('undoLast');
    undoCalls++;
    if (failUndo) throw const DiscoveryFailure();
    if (nothingToUndo || decisions.isEmpty) return null;
    return decisions.removeLast().target;
  }
}

PreviewCard previewCard(
  String id, {
  String name = '서윤의 작은 취향',
  String? headline = '출근 전 30초, 오늘의 손목 루틴',
  FeeBand feeBand = FeeBand.w300k,
  List<String> tags = const ['얼굴출연없음', '소품'],
}) => PreviewCard(
  creatorId: id,
  displayName: name,
  headline: headline,
  feeBand: feeBand,
  tags: tags,
);

/// 테스트용 대상 모양을 짧게 만든다.
class DiscoveryTargetStub {
  const DiscoveryTargetStub(this.id);

  final String id;

  DiscoveryTarget get target => DiscoveryTarget.creator(id);
}

StoreCard discoveryStore(
  String id, {
  String name = '한그릇 라멘',
  String headline = '진한 국물을 12시간 끓이는 작은 라멘집이에요.',
  String? rewardLine = '식사권 + 조회수 수당',
  String? otherSido,
  StoreSummary? summary,
}) => StoreCard(
  store: summary ?? ramenStore(id: id, name: name),
  headline: headline,
  rewardLine: rewardLine,
  otherSido: otherSido,
  tags: const ['소상공인', '팔로워무관'],
);

/// 서버 `listCampaignRecommendations`의 가게 카드 한 장(JSON). 생성 클라이언트를 거쳐 읽는 시험에 쓴다.
Map<String, Object?> serverStoreCard(String id, {String name = '한그릇 라멘'}) => {
  'kind': 'STORE',
  'headline': '진한 국물을 12시간 끓이는 작은 라멘집이에요.',
  'rewardLine': '식사권 + 조회수 수당',
  'otherSido': null,
  'photoUrl': null,
  'reasons': <String>[],
  'tags': ['소상공인', '팔로워무관'],
  'store': {
    'id': id,
    'name': name,
    'industry': 'FOOD_CAFE',
    'category': '라멘집',
    'neighborhood': '성수동',
    'regionSido': '서울특별시',
    'regionSigungu': '성동구',
    'coverPhotoUrl': null,
    'defaultTerms': {
      'format': 'REELS',
      'pieces': 1,
      'fixedCash': 0,
      'maxCashBurden': 60000,
      'settlementMethod': 'PER_VIEW',
      'usageRights': 'STORE_REPOST_3M',
      'viewRatePerThousand': 2000,
      'perViewCap': 60000,
      'voucherName': '식사권',
      'voucherValue': 40000,
      'voucherPeople': 2,
    },
  },
};

/// 서버가 통합 2 전까지 같은 목록에 섞어 내려 주는 캠페인 카드 한 장(JSON). 앱은 읽을 때 버린다.
Map<String, Object?> serverCampaignCard(String id, {String brand = '느린 결'}) => {
  'kind': 'CAMPAIGN',
  'campaignId': id,
  'brandName': brand,
  'brandTagline': '일상의 주얼리',
  'headline': '아침 루틴',
  'fee': 300000,
  'productProvided': true,
  'photoUrl': null,
  'reasons': ['FEE'],
  'tags': ['릴스'],
};

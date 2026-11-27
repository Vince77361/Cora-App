import 'dart:async';

import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/interests/domain/interest_card.dart';
import 'package:cora/features/interests/domain/interests_repository.dart';
import 'package:cora/features/interests/domain/match_info.dart';

/// 손으로 쓴 가짜 관심 저장소. 저장한 카드와 서로 관심 정보를 흉내 낸다.
class FakeInterestsRepository implements InterestsRepository {
  FakeInterestsRepository({List<InterestCard>? cards, this.match})
    : cards = cards ?? [];

  /// 서버가 주는 저장한 카드(서버 순서).
  List<InterestCard> cards;
  MatchInfo? match;

  bool failFetch = false;
  bool failMatch = false;

  /// 설정하면 [fetchSaved]·[fetchMatch]가 이 Completer가 끝날 때까지 기다린다(느린 원격을 흉내 낸다).
  Completer<void>? holdSaved;
  Completer<void>? holdMatch;

  int fetchCalls = 0;
  final matchesFetched = <String>[];

  @override
  Future<List<InterestCard>> fetchSaved() async {
    fetchCalls++;
    await holdSaved?.future;
    if (failFetch) throw const InterestsFailure();
    return List.of(cards);
  }

  @override
  Future<MatchInfo> fetchMatch(String collaborationId) async {
    matchesFetched.add(collaborationId);
    await holdMatch?.future;
    if (failMatch) throw const InterestsFailure();
    return match ?? (throw const InterestsFailure());
  }
}

InterestCard campaignCard(
  String id, {
  String? name,
  InterestState state = InterestState.waiting,
  String? headline = '느린 결, 일상의 주얼리',
  int fee = 300000,
  DateTime? startFrom,
  String? collaborationId,
}) => InterestCard(
  target: DiscoveryTarget.campaign(id),
  name: name ?? id,
  shortName: name ?? id,
  headline: headline,
  state: state,
  fee: fee,
  startFrom: startFrom,
  collaborationId:
      collaborationId ?? (state == InterestState.mutual ? 'collab-$id' : null),
);

MatchInfo matchInfo({
  String collaborationId = 'collab-1',
  String brandName = '모아 스튜디오',
  String? brandTagline = '느린 결, 일상의 주얼리',
  String creatorName = '서윤의 작은 취향',
  bool isBrand = true,
  int pendingProposals = 1,
  int baseVersion = 1,
  String? conversationId = 'conv-1',
}) => MatchInfo(
  collaborationId: collaborationId,
  brandName: brandName,
  brandTagline: brandTagline,
  creatorName: creatorName,
  isBrand: isBrand,
  conversationId: conversationId,
  pendingProposals: pendingProposals,
  baseVersion: baseVersion,
);

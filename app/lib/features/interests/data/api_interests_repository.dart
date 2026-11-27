import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';

import '../../../core/network/api_error.dart';

import '../../discovery/domain/discovery_target.dart';
import '../../principles/domain/principles.dart' show FeeBand;
import '../domain/interest_card.dart';
import '../domain/interests_repository.dart';
import '../domain/match_info.dart';

/// 생성된 API 클라이언트(`cora_api`)로 관심 목록과 서로 관심 정보를 읽는다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiInterestsRepository implements InterestsRepository {
  ApiInterestsRepository(api.ApiClient client)
    : _discovery = api.DiscoveryApi(client),
      _collaborations = api.CollaborationsApi(client),
      // 크리에이터 05의 `받은 제안 보기` 수와 판본 번호를 읽는다. 05와 함께 Task 5(크리에이터 03 개편)가 지운다.
      _terms = api.TermsApi(client),
      _creators = api.CreatorsApi(client),
      _cardDetails = api.CardDetailsApi(client);

  final api.DiscoveryApi _discovery;
  final api.CollaborationsApi _collaborations;
  final api.TermsApi _terms;
  final api.CreatorsApi _creators;
  final api.CardDetailsApi _cardDetails;

  @override
  Future<List<InterestCard>> fetchSaved() => _guard(() async {
    final rows = await _discovery.listInterests(tab: api.InterestTab.saved);
    if (rows == null) throw const InterestsFailure();
    return [for (final m in rows) _card(m)];
  });

  @override
  Future<MatchInfo> fetchMatch(String collaborationId) => _guard(() async {
    final collaboration = await _collaborations.getCollaboration(
      collaborationId,
    );
    final latest = await _terms.getLatestTerms(collaborationId);
    if (collaboration == null || latest == null) {
      throw const InterestsFailure();
    }
    final counterpart = collaboration.counterpart;
    final pending = latest.myTurn ? 1 : 0;
    final baseVersion = latest.terms.version;

    // 크리에이터 쪽: 브랜드의 이름은 협업의 캠페인에, 한 줄 소개는 캠페인 상세에 있다(읽지 못하면 표지가
    // 브랜드 이름으로 대신하므로 소개만 없는 채로 둔다). 내 이름과 사진은 내 프로필이다.
    final me = await _creators.getMyCreatorProfile();
    if (me == null) throw const InterestsFailure();
    final campaignId = collaboration.campaign?.id;
    String? tagline;
    if (campaignId != null) {
      try {
        tagline = (await _cardDetails.getCampaignDetail(
          campaignId,
        ))?.brandTagline;
      } catch (_) {
        tagline = null;
      }
    }
    return MatchInfo(
      collaborationId: collaborationId,
      brandName: collaboration.campaign?.brandName ?? counterpart.name,
      brandTagline: tagline,
      brandPhotoUrl: counterpart.photoUrl,
      creatorName: me.displayName,
      creatorPhotoUrl: me.photoUrl,
      isBrand: false,
      conversationId: collaboration.conversationId,
      pendingProposals: pending,
      baseVersion: baseVersion,
    );
  });

  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on InterestsFailure {
      rethrow;
    } catch (error) {
      // 사용자에게는 같은 실패지만 원인을 알 수 있게 종류와 상태 코드만 남긴다(응답 본문과 문구는 남기지 않는다).
      if (kDebugMode) {
        final parsed = ApiError.from(error);
        debugPrint(
          '[interests] 읽기 실패: 종류=${error.runtimeType} '
          '상태=${parsed.status} 코드=${parsed.code}',
        );
      }
      throw const InterestsFailure();
    }
  }

  static InterestCard _card(api.InterestCardModel m) => InterestCard(
    target: DiscoveryTarget(
      m.targetKind == api.SwipeTargetKind.CREATOR
          ? DiscoveryTargetKind.creator
          : DiscoveryTargetKind.campaign,
      m.targetId,
    ),
    name: m.name,
    shortName: m.shortName,
    headline: m.headline,
    photoUrl: m.photoUrl,
    state: _state(m.state),
    fee: m.feeLabel,
    feeBand: m.feeBand == null ? null : _feeBand(m.feeBand!),
    startFrom: _dateOnly(m.startFrom),
    hasProposal: m.hasProposal,
    collaborationId: m.collaborationId,
  );

  static InterestState _state(api.InterestState s) => switch (s) {
    api.InterestState.MUTUAL => InterestState.mutual,
    api.InterestState.WAITING => InterestState.waiting,
    _ => InterestState.held,
  };

  static FeeBand _feeBand(api.FeeBand b) => switch (b) {
    api.FeeBand.W200K => FeeBand.w200k,
    api.FeeBand.W300K => FeeBand.w300k,
    api.FeeBand.W400K => FeeBand.w400k,
    _ => FeeBand.w500kPlus,
  };

  /// 서버의 날짜(`2026-11-16`)는 시각이 없다. 어느 시간대로 읽었든 연·월·일 칸만 취해 그날의 0시로 둔다.
  static DateTime? _dateOnly(DateTime? at) =>
      at == null ? null : DateTime(at.year, at.month, at.day);
}

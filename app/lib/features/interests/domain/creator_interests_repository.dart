import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../proposals/domain/proposal.dart';

/// 크리에이터 03(관심)이 서버에서 읽는 두 목록. `저장` 칸은 크리에이터의 가게 저장이 서버에 없어 늘 비어 있으므로
/// 포트에 없다(광고주 통합 1, M18).
abstract class CreatorInterestsRepository {
  /// 보낸 관심: 내가 지원한 가게. 최근에 지원한 순이다. 실패하면 [InterestsFailure].
  Future<List<AppliedStore>> fetchAppliedStores();

  /// 보낸 제안: 내가 먼저 보낸 제안(F6). 실패하면 [InterestsFailure].
  Future<List<ProposalRow>> fetchSentProposals();
}

/// 내가 지원한 가게 하나.
class AppliedStore {
  const AppliedStore({
    required this.storeId,
    required this.name,
    required this.appliedAt,
    this.photoUrl,
  });

  final String storeId;
  final String name;
  final String? photoUrl;
  final DateTime appliedAt;
}

/// 서버와 주고받지 못했다. 서버 응답의 문구는 담지 않는다.
class InterestsFailure implements Exception {
  const InterestsFailure();

  @override
  String toString() => 'InterestsFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final creatorInterestsRepositoryProvider = Provider<CreatorInterestsRepository>(
  (ref) => throw UnimplementedError(
    'creatorInterestsRepositoryProvider must be overridden',
  ),
);

import 'package:cora/features/interests/domain/creator_interests_repository.dart';
import 'package:cora/features/proposals/domain/proposal.dart';

/// 손으로 쓴 가짜 크리에이터 관심 저장소. 지원한 가게와 내가 먼저 보낸 제안을 흉내 낸다.
class FakeCreatorInterestsRepository implements CreatorInterestsRepository {
  FakeCreatorInterestsRepository({
    List<AppliedStore>? applied,
    List<ProposalRow>? proposals,
  }) : applied = applied ?? [],
       proposals = proposals ?? [];

  List<AppliedStore> applied;
  List<ProposalRow> proposals;

  /// true면 두 목록 모두 [InterestsFailure]를 던진다.
  bool failFetch = false;

  int fetchCalls = 0;

  @override
  Future<List<AppliedStore>> fetchAppliedStores() async {
    fetchCalls++;
    if (failFetch) throw const InterestsFailure();
    return List.of(applied);
  }

  @override
  Future<List<ProposalRow>> fetchSentProposals() async {
    if (failFetch) throw const InterestsFailure();
    return List.of(proposals);
  }
}

AppliedStore appliedStore(String storeId, {String? name, String? photoUrl}) =>
    AppliedStore(
      storeId: storeId,
      name: name ?? storeId,
      photoUrl: photoUrl,
      appliedAt: DateTime.utc(2026, 11, 20),
    );

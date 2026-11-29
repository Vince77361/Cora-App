import '../../proposals/domain/proposal.dart';
import '../domain/creator_interests_repository.dart';

/// 서버 목록이 아직 없다(광고주 통합 1 설계 빈틈). 통합 2가 끝점을 더하면 이 파일만 바꾼다.
class ApiCreatorInterestsRepository implements CreatorInterestsRepository {
  const ApiCreatorInterestsRepository();

  @override
  Future<List<AppliedStore>> fetchAppliedStores() async => const [];

  @override
  Future<List<ProposalRow>> fetchSentProposals() async => const [];
}

import 'package:cora_api/api.dart' as api;

import '../../proposals/data/api_proposal_repository.dart';
import '../../proposals/domain/proposal.dart';
import '../domain/creator_interests_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 크리에이터 03의 보낸 관심·보낸 제안 목록을 읽는다. 생성된 타입은 이 파일
/// 밖으로 내보내지 않는다.
class ApiCreatorInterestsRepository implements CreatorInterestsRepository {
  ApiCreatorInterestsRepository(api.ApiClient client)
    : _applications = api.MyApplicationsApi(client),
      _proposals = api.ProposalsApi(client);

  final api.MyApplicationsApi _applications;
  final api.ProposalsApi _proposals;

  @override
  Future<List<AppliedStore>> fetchAppliedStores() => _guard(() async {
    final rows = await _applications.listMyApplications();
    if (rows == null) throw const InterestsFailure();
    return [
      for (final m in rows)
        AppliedStore(
          storeId: m.storeId,
          name: m.storeName,
          photoUrl: m.photoUrl,
          appliedAt: m.appliedAt,
        ),
    ];
  });

  /// 사장님 저장함의 보낸 제안처럼 진행 중인 제안만 본다. 서버는 받은 오퍼와 보낸 제안을 한 목록으로 주므로 내가
  /// 시작한 것(F6)만 남긴다.
  @override
  Future<List<ProposalRow>> fetchSentProposals() => _guard(() async {
    final rows = await _proposals.listProposals(api.ProposalTab.active);
    if (rows == null) throw const InterestsFailure();
    return [
      for (final m in rows)
        if (m.initiatedBy == api.OfferParty.CREATOR)
          ApiProposalRepository.rowFromWire(m),
    ];
  });

  /// 서버 응답의 문구는 담지 않는다. 03은 실패하면 다시 시도 상태 하나만 보인다.
  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on InterestsFailure {
      rethrow;
    } catch (_) {
      throw const InterestsFailure();
    }
  }
}

import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../collaboration/domain/collaboration.dart';
import '../domain/production_guide.dart';
import '../domain/production_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 기획 가이드를 읽고 저장·요청한다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiProductionRepository implements ProductionRepository {
  ApiProductionRepository(api.ApiClient client)
    : _guides = api.GuidesApi(client);

  final api.GuidesApi _guides;

  @override
  Future<ProductionGuide> fetchGuide(String collaborationId) =>
      _guard(() => _guides.getProductionGuide(collaborationId));

  @override
  Future<ProductionGuide> saveGuideDraft(
    String collaborationId,
    List<String> scenes,
  ) => _guard(
    () => _guides.saveProductionGuideDraft(
      collaborationId,
      api.GuideScenesDto(scenes: scenes),
    ),
  );

  @override
  Future<ProductionGuide> requestGuideReview(
    String collaborationId,
    List<String> scenes,
  ) => _guard(
    () => _guides.requestGuideReview(
      collaborationId,
      api.GuideScenesDto(scenes: scenes),
    ),
  );

  @override
  Future<ProductionGuide> requestRevision(String collaborationId) =>
      _guard(() => _guides.requestGuideRevision(collaborationId));

  /// 어떤 실패든 [ProductionFailure] 하나로 모은다. 서버 문구는 4xx일 때만 담는다: 5xx 본문에는 내부 사정이
  /// 섞일 수 있어 화면에 보이지 않는다.
  static Future<ProductionGuide> _guard(
    Future<api.ProductionGuideModel?> Function() call,
  ) async {
    try {
      final m = await call();
      if (m == null) throw const ProductionFailure();
      return _fromModel(m);
    } on ProductionFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      final status = e.status;
      throw ProductionFailure(
        notFound: e.isNotFound,
        conflict: e.isConflict,
        message: status != null && status >= 400 && status < 500
            ? e.message
            : null,
      );
    }
  }

  static ProductionGuide _fromModel(api.ProductionGuideModel m) =>
      ProductionGuide(
        collaborationId: m.collaborationId,
        role: m.myRole == api.CollaborationRole.COMMISSIONER
            ? CollaborationRole.commissioner
            : CollaborationRole.creator,
        termsVersion: m.termsVersion,
        title: m.title,
        brandDecides: List.unmodifiable(m.brandDecides),
        creatorDecides: List.unmodifiable(m.creatorDecides),
        scenes: List.unmodifiable(m.scenes),
        canEdit: m.canEdit,
        canRequestRevision: m.canRequestRevision,
        revisionRequested: m.revisionRequested,
        hasUnsharedChanges: m.hasUnsharedChanges,
        draftSavedAt: m.draftSavedAt,
        sharedAt: m.sharedAt,
      );
}

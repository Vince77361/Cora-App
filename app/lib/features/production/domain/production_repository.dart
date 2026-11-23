import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'draft_comment.dart';
import 'draft_overview.dart';
import 'draft_uploader.dart';
import 'draft_version.dart';
import 'production_guide.dart';

/// 기획 가이드(13)와 초안(올리기, 검토 14)을 읽고 쓰는 포트.
abstract class ProductionRepository {
  /// 협업 [collaborationId]의 기획 가이드. 계약 전이거나 내 것이 아니면 [ProductionFailure]다.
  Future<ProductionGuide> fetchGuide(String collaborationId);

  /// 나만 보는 초안 저장(크리에이터만). 단계도 알림도 바꾸지 않는다.
  Future<ProductionGuide> saveGuideDraft(
    String collaborationId,
    List<String> scenes,
  );

  /// 브랜드에 검토 요청(크리에이터만). [scenes]를 저장하고 브랜드에게 보여 준다.
  Future<ProductionGuide> requestGuideReview(
    String collaborationId,
    List<String> scenes,
  );

  /// 방향 수정 요청(브랜드만).
  Future<ProductionGuide> requestRevision(String collaborationId);

  /// 협업 [collaborationId]의 초안 현황. 계약 전이거나 내 것이 아니면 [ProductionFailure]다.
  Future<DraftOverview> fetchOverview(String collaborationId);

  /// 새 판본을 만든다(크리에이터만). 올릴 편 구성을 보내면 파일마다 올리기 주소와 토큰을 받는다. 올리다 만 판본이
  /// 있으면 서버가 버리고 새로 만든다.
  Future<DraftUpload> createVersion(
    String collaborationId,
    List<PieceManifest> pieces,
  );

  /// 올리다 만 판본의 올리기 토큰을 새로 받는다(2시간 만료 뒤, 앱을 다시 켠 뒤).
  Future<DraftUpload> reissueTokens(String draftId);

  /// 파일을 다 올렸다고 알려 판본을 제출한다. 서버가 저장소의 실제 파일을 확인한다.
  Future<DraftVersion> complete(String draftId);

  /// 올리던 판본을 버린다(파일도 지운다).
  Future<void> abandon(String draftId);

  /// 제출한 판본과 서명된 보기 주소(1시간).
  Future<DraftVersion> fetchVersion(String draftId);

  /// 구간 댓글을 남긴다.
  Future<DraftComment> comment(String draftId, CommentInput input);

  /// 내 쪽 `광고 표시를 확인했어요`를 켜거나 끈다.
  Future<DraftVersion> setAdDisclosure(String draftId, bool confirmed);

  /// 이 판본의 게시를 승인한다(브랜드만). 그사이 새 판본이 올라왔으면 [StaleDraftVersion]을 던진다.
  Future<DraftVersion> approve(String draftId, int version);

  /// 수정을 한 번 더 허용한다(브랜드만).
  Future<DraftOverview> allowExtra(String collaborationId);
}

/// 서버에 닿지 못했거나 서버가 거절했다.
///
/// [message]는 서버가 화면에 그대로 보이라고 보낸 문구다(4xx일 때만). 서버 내부 오류(5xx)나 연결 문제는
/// 문구 없이 [message]가 null이라 화면이 일반 문구를 쓴다.
class ProductionFailure implements Exception {
  const ProductionFailure({
    this.notFound = false,
    this.conflict = false,
    this.message,
  });

  /// 서버가 404로 답했다(볼 수 없는 협업이다).
  final bool notFound;

  /// 서버가 409로 답했다(그사이 바뀌었거나 지금은 할 수 없다).
  final bool conflict;
  final String? message;

  @override
  String toString() =>
      'ProductionFailure(notFound: $notFound, conflict: $conflict)';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final productionRepositoryProvider = Provider<ProductionRepository>(
  (ref) => throw UnimplementedError(
    'productionRepositoryProvider must be overridden',
  ),
);

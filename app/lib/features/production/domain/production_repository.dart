import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'production_guide.dart';

/// 기획 가이드(13)를 읽고 저장·검토 요청·방향 수정 요청을 하는 포트. 초안 검토(14)의 메서드는 11번 작업이
/// 더한다.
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

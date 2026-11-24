import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'retrospective.dart';

/// 회고(15)를 읽고 쓰는 포트. 내 회고만 다룬다.
abstract class RetrospectiveRepository {
  /// 협업 [collaborationId]에 남긴 내 회고. 아직 없으면 null이다.
  Future<Retrospective?> fetchMine(String collaborationId);

  /// 내 회고를 저장한다(처음이면 만들고 아니면 고친다). 정산이 끝나기 전이면 [RetrospectiveFailure]다.
  Future<Retrospective> save(String collaborationId, RetrospectiveInput input);
}

/// 서버에 닿지 못했거나 서버가 거절했다. [message]는 서버가 화면에 그대로 보이라고 보낸 문구(4xx일 때만)다.
class RetrospectiveFailure implements Exception {
  const RetrospectiveFailure({
    this.notFound = false,
    this.conflict = false,
    this.message,
  });

  final bool notFound;
  final bool conflict;
  final String? message;

  @override
  String toString() =>
      'RetrospectiveFailure(notFound: $notFound, conflict: $conflict)';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final retrospectiveRepositoryProvider = Provider<RetrospectiveRepository>(
  (ref) => throw UnimplementedError(
    'retrospectiveRepositoryProvider must be overridden',
  ),
);

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'place_link_card.dart';

/// 게시글-가게 확인 카드를 읽고 답하는 포트. 내 가게의 줄만 다룬다.
abstract class PlaceLinkRepository {
  /// 아직 답하지 않은 카드. 최신 순이다.
  Future<List<PlaceLinkCard>> pending();

  /// `맞아요`. 글이 내 가게의 것이 된다.
  Future<PlaceLinkCard> confirm(String id);

  /// `아니에요`. 이 글은 다시 묻지 않는다.
  Future<PlaceLinkCard> reject(String id);

  /// 잘못 붙은 글을 뗀다. 게시글 목록 화면이 쓴다.
  Future<PlaceLinkCard> unlink(String id);
}

/// 서버에 닿지 못했거나 서버가 거절했다. [message]는 서버가 화면에 그대로 보이라고 보낸 문구(4xx일 때만)다.
class PlaceLinkFailure implements Exception {
  const PlaceLinkFailure({
    this.isConflict = false,
    this.isNotFound = false,
    this.message,
  });

  /// 이미 답했거나 다른 가게에 연결된 곳이다(409).
  final bool isConflict;

  /// 없는 줄이거나 내 줄이 아니다(404).
  final bool isNotFound;
  final String? message;

  @override
  String toString() =>
      'PlaceLinkFailure(conflict: $isConflict, notFound: $isNotFound)';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final placeLinkRepositoryProvider = Provider<PlaceLinkRepository>(
  (ref) => throw UnimplementedError(
    'placeLinkRepositoryProvider must be overridden',
  ),
);

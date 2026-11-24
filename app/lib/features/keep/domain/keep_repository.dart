import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'keep_entry.dart';

/// 보관함(D5)을 읽고 쓰는 포트. 내 줄만 다룬다.
abstract class KeepRepository {
  /// [tab]에 보이는 내 줄을 끝난 시각의 최근 순으로.
  Future<List<KeepEntry>> fetch(KeepTab tab);

  /// 줄의 `가능한 날`과 `희망 제작비`를 고친다. 인자를 주지 않으면 그 값은 그대로 두고, 값을 지우려면
  /// `clearAvailableFrom`·`clearHopeFee`를 쓴다.
  Future<KeepEntry> update(
    String id, {
    DateTime? availableFrom,
    int? hopeFee,
    bool clearAvailableFrom = false,
    bool clearHopeFee = false,
  });

  /// 재협업 인사 글을 만든다. 보내지 않는다. 대화방이 닫혔거나, 하루 한도(10번)를 넘었거나, 만들지 못하면
  /// [KeepFailure]다.
  Future<({String conversationId, String text})> makeGreeting(String id);
}

/// 서버에 닿지 못했거나 서버가 거절했다. [message]는 서버가 화면에 그대로 보이라고 보낸 문구(4xx일 때만)다.
class KeepFailure implements Exception {
  const KeepFailure({
    this.notFound = false,
    this.conflict = false,
    this.rateLimited = false,
    this.message,
  });

  final bool notFound;
  final bool conflict;

  /// 서버가 429로 답했다(재협업 인사 글을 오늘 열 번 만들었다).
  final bool rateLimited;
  final String? message;

  @override
  String toString() =>
      'KeepFailure(notFound: $notFound, conflict: $conflict, rateLimited: $rateLimited)';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final keepRepositoryProvider = Provider<KeepRepository>(
  (ref) =>
      throw UnimplementedError('keepRepositoryProvider must be overridden'),
);

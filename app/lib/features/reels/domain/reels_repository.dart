import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'reel_item.dart';

/// 릴스 피드 한 쪽. [nextCursor]가 null이면 한 바퀴를 다 돈 것이다.
class ReelsPage {
  const ReelsPage({required this.items, this.nextCursor});

  final List<ReelItem> items;
  final String? nextCursor;
}

/// 광고주가 릴스 피드를 서버에서 읽고 본 기록을 남기는 포트.
abstract class ReelsRepository {
  /// [cursor] 다음 쪽(없으면 처음부터). 실패하면 [ReelsFailure]를 던진다.
  Future<ReelsPage> fetch({String? cursor});

  /// 릴스 한 칸을 봤다고 서버에 알린다. 실패해도 화면은 신경 쓰지 않으므로 호출하는 쪽이 무시한다.
  Future<void> recordView(String postId);
}

/// 서버와 주고받지 못했다. 서버 응답의 문구는 담지 않는다.
class ReelsFailure implements Exception {
  const ReelsFailure();

  @override
  String toString() => 'ReelsFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final reelsRepositoryProvider = Provider<ReelsRepository>(
  (ref) =>
      throw UnimplementedError('reelsRepositoryProvider must be overridden'),
);

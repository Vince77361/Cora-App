import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/reel_item.dart';
import '../../domain/reels_repository.dart';

/// 릴스 피드의 값. [items]는 위에서부터 보여 주는 순서이고, [nextCursor]가 null이면 한 바퀴를 다 돌았다.
class ReelsFeedState {
  const ReelsFeedState({required this.items, this.nextCursor});

  final List<ReelItem> items;
  final String? nextCursor;

  ReelsFeedState copyWith({
    List<ReelItem>? items,
    String? Function()? nextCursor,
  }) => ReelsFeedState(
    items: items ?? this.items,
    nextCursor: nextCursor == null ? this.nextCursor : nextCursor(),
  );
}

/// 찾기의 `릴스` 쪽. 화면을 떠나면 버리고 다시 열 때 처음부터 새로 받는다. 실패는 자동으로 다시 받지 않고
/// 오류 화면의 `다시 시도`를 누를 때만 다시 받는다.
final reelsFeedViewModelProvider =
    AsyncNotifierProvider.autoDispose<ReelsFeedViewModel, ReelsFeedState>(
      ReelsFeedViewModel.new,
      retry: (_, _) => null,
    );

class ReelsFeedViewModel extends AsyncNotifier<ReelsFeedState> {
  bool _loadingMore = false;

  /// 이 세션에서 신고해 뺀 칸. 한 바퀴가 다시 시작돼 서버가 같은 칸을 또 줘도 다시 넣지 않는다.
  final _removed = <String>{};

  ReelsRepository get _repo => ref.read(reelsRepositoryProvider);

  @override
  Future<ReelsFeedState> build() async {
    _removed.clear();
    final page = await _repo.fetch();
    return ReelsFeedState(
      items: _dedupe(const [], page.items),
      nextCursor: page.nextCursor,
    );
  }

  void reload() => ref.invalidateSelf();

  /// 남은 칸이 얼마 없을 때 부른다. 커서로 이어 받고, 커서가 없으면(한 바퀴를 다 돌았으면) 커서 없이 처음부터 다시
  /// 받는다. 이미 목록에 있는 칸은 버린다. 이어 받는 도중 또 부르면 무시하고, 실패는 조용히 넘긴다(다음에 넘길 때
  /// 다시 시도한다).
  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || _loadingMore) return;
    _loadingMore = true;
    try {
      final page = await _repo.fetch(cursor: current.nextCursor);
      // 기다리는 사이 신고로 칸이 빠졌을 수 있어 지금의 목록에 더한다.
      final latest = state.value ?? current;
      final fresh = _dedupe(latest.items, page.items);
      // 새로 받은 칸이 없으면 목록을 그대로 둔다(같은 목록이 다시 들어오면 화면이 또 더 받으라고 하기 때문이다).
      if (fresh.isNotEmpty || page.nextCursor != latest.nextCursor) {
        state = AsyncData(
          latest.copyWith(
            items: fresh.isEmpty ? null : [...latest.items, ...fresh],
            nextCursor: () => page.nextCursor,
          ),
        );
      }
    } on Object catch (error) {
      if (kDebugMode) debugPrint('[reels] 이어 받기 실패: ${error.runtimeType}');
    } finally {
      _loadingMore = false;
    }
  }

  /// 칸에 1초 이상 머물렀다. 기록이 실패해도 화면은 모른 척한다.
  void onViewed(ReelItem item) {
    unawaited(_repo.recordView(item.postId).catchError((Object _) {}));
  }

  /// 신고한 칸을 목록에서 바로 뺀다.
  void remove(String postId) {
    final current = state.value;
    if (current == null) return;
    _removed.add(postId);
    state = AsyncData(
      current.copyWith(
        items: [
          for (final item in current.items)
            if (item.postId != postId) item,
        ],
      ),
    );
  }

  List<ReelItem> _dedupe(List<ReelItem> existing, List<ReelItem> incoming) {
    final seen = {for (final item in existing) item.postId};
    final fresh = <ReelItem>[];
    for (final item in incoming) {
      if (_removed.contains(item.postId) || !seen.add(item.postId)) continue;
      fresh.add(item);
    }
    return fresh;
  }
}

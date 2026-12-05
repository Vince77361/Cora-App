import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../reports/domain/reported_post_ids.dart';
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

  /// 커서 없이 처음부터 다시 받을 때마다 하나씩 오르는 세대. 받은 칸의 [ReelItem.entryKey]에 들어가서, 한 바퀴 뒤에
  /// 같은 게시물이 목록에 또 나와도 칸마다 재생기와 본 기록이 따로 간다.
  int _generation = 0;

  /// 한 바퀴 뒤 다시 받을 때, 목록 끝의 이만큼(지금 칸 + 남은 칸 3개)은 아직 지나지 않은 칸이라 같은 게시물을
  /// 또 받지 않는다(같은 칸이 바로 이어 두 번 나오지 않게).
  static const _unreachedTail = 4;

  /// 이 세션에서 신고해 뺀 칸. 한 바퀴가 다시 시작돼 서버가 같은 칸을 또 줘도 다시 넣지 않는다.
  final _removed = <String>{};

  ReelsRepository get _repo => ref.read(reelsRepositoryProvider);

  @override
  Future<ReelsFeedState> build() async {
    _removed.clear();
    _generation = 0;
    // 다른 화면(프로필 크게 보기)에서 신고한 칸도 바로 뺀다. 이 화면이 아래에 가려져 있어도 돌아왔을 때 이미 빠져 있다.
    ref.listen(reportedPostIdsProvider, (previous, next) {
      for (final id in next.difference(previous ?? const <String>{})) {
        remove(id);
      }
    });
    final page = await _repo.fetch();
    return ReelsFeedState(
      items: _accept(const [], page.items, generation: 0),
      nextCursor: page.nextCursor,
    );
  }

  void reload() => ref.invalidateSelf();

  /// 남은 칸이 얼마 없을 때 부른다. 커서로 이어 받고, 커서가 없으면(한 바퀴를 다 돌았으면) 커서 없이 처음부터 다시
  /// 받는다(서버가 순환을 올려 처음부터 준다). 같은 세대 안에서 이미 있는 칸은 쪽 경계의 겹침이라 버리고, 새 세대에서는
  /// 이전 세대에 나온 칸도 받되 아직 지나지 않은 끝 칸과 같은 게시물만 버린다. 이어 받는 도중 또 부르면 무시하고,
  /// 실패는 조용히 넘긴다(다음에 넘길 때 다시 시도한다).
  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || _loadingMore) return;
    _loadingMore = true;
    try {
      final restart = current.nextCursor == null;
      final page = await _repo.fetch(cursor: current.nextCursor);
      // 기다리는 사이 신고로 칸이 빠졌을 수 있어 지금의 목록에 더한다.
      final latest = state.value ?? current;
      final generation = restart ? ++_generation : _generation;
      final fresh = _accept(
        latest.items,
        page.items,
        generation: generation,
        avoidTail: restart,
      );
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

  /// 칸에 1초 이상 머물렀다. 기록이 실패해도 화면은 모른 척한다. 한 바퀴가 끝난 뒤(`nextCursor`가 null) 끝 근처의
  /// 칸 기록이 서버에 닿으면 한 번 더 이어 받는다: 서버는 이 기록을 보고서야 "다 봤다"를 알고 순환을 올려 처음부터
  /// 준다.
  void onViewed(ReelItem item) {
    unawaited(
      _repo
          .recordView(item.postId)
          .catchError((Object _) {})
          .whenComplete(() => _continueAfterLastView(item)),
    );
  }

  void _continueAfterLastView(ReelItem item) {
    try {
      final current = state.value;
      if (current == null || current.nextCursor != null) return;
      final at = current.items.indexWhere((e) => e.key == item.key);
      if (at >= 0 && at >= current.items.length - _unreachedTail) {
        unawaited(loadMore());
      }
    } on Object {
      // 그 사이 화면이 닫혀 뷰모델이 없어졌다.
    }
  }

  /// 신고한 칸을 목록에서 바로 뺀다(어느 세대의 같은 게시물이든).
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

  /// [incoming]을 [generation]의 칸으로 이름 붙여 걸러 낸다: 신고해 뺀 게시물, 같은 세대에 이미 있는 칸([existing]의
  /// 같은 키)을 버린다. [avoidTail]이면(한 바퀴 뒤 처음부터 다시 받을 때) 아직 지나지 않은 칸과 겹치지 않게 한다:
  /// 알려진 게시물이 [_unreachedTail]개를 넘으면 목록 끝 칸들과 같은 게시물을 버린다. 그 이하의 작은 피드는 끝
  /// 칸들이 게시물 전부라 그렇게 하면 응답이 통째로 버려져 다시 막히므로, 바로 앞 칸과 같은 게시물만 막는다(게시물이
  /// 하나뿐이면 그대로 되풀이한다).
  List<ReelItem> _accept(
    List<ReelItem> existing,
    List<ReelItem> incoming, {
    required int generation,
    bool avoidTail = false,
  }) {
    // 이 실행에서 신고한 게시물은 서버가 같은 칸을 또 줘도(다른 화면의 신고가 아직 반영되지 않았을 때) 받지 않는다.
    final reported = ref.read(reportedPostIdsProvider);
    final seen = {for (final item in existing) item.key};
    final known = {for (final item in existing) item.postId};
    final small = avoidTail && known.length <= _unreachedTail;
    final tail = avoidTail && !small
        ? {
            for (final item in existing.skip(
              math.max(0, existing.length - _unreachedTail),
            ))
              item.postId,
          }
        : const <String>{};
    String? previous = existing.isEmpty ? null : existing.last.postId;
    final fresh = <ReelItem>[];
    for (final item in incoming) {
      final tagged = item.withEntryKey('$generation:${item.postId}');
      if (_removed.contains(item.postId) ||
          reported.contains(item.postId) ||
          tail.contains(item.postId) ||
          !seen.add(tagged.key)) {
        continue;
      }
      if (small && known.length > 1 && item.postId == previous) continue;
      fresh.add(tagged);
      previous = item.postId;
    }
    return fresh;
  }
}

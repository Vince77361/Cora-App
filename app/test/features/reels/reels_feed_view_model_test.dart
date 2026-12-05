import 'dart:async';

import 'package:cora/features/reels/domain/reels_repository.dart';
import 'package:cora/features/reports/domain/reported_post_ids.dart';
import 'package:cora/features/reels/presentation/viewmodels/reels_feed_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'reel_fixtures.dart';

ReelsPage _page(List<int> ids, {String? next}) =>
    ReelsPage(items: [for (final i in ids) videoReel(i)], nextCursor: next);

ProviderContainer _container(FakeReelsRepository repo) {
  final container = ProviderContainer(
    overrides: [reelsRepositoryProvider.overrideWithValue(repo)],
  );
  addTearDown(container.dispose);
  // autoDispose라 시험 동안 붙들어 둔다.
  container.listen(reelsFeedViewModelProvider, (_, _) {});
  return container;
}

List<String> _ids(ProviderContainer c) => [
  for (final item in c.read(reelsFeedViewModelProvider).requireValue.items)
    item.postId,
];

void main() {
  test('loads the first page without a cursor', () async {
    final repo = FakeReelsRepository([
      _page([1, 2, 3], next: 'c1'),
    ]);
    final container = _container(repo);

    await container.read(reelsFeedViewModelProvider.future);

    expect(repo.cursors, [null]);
    expect(_ids(container), ['p1', 'p2', 'p3']);
    expect(
      container.read(reelsFeedViewModelProvider).requireValue.nextCursor,
      'c1',
    );
  });

  test('loads the next page near the end and drops duplicates', () async {
    final repo = FakeReelsRepository([
      _page([1, 2, 3], next: 'c1'),
      _page([3, 4, 4, 5], next: 'c2'),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);

    await container.read(reelsFeedViewModelProvider.notifier).loadMore();

    expect(repo.cursors, [null, 'c1']);
    expect(_ids(container), ['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(
      container.read(reelsFeedViewModelProvider).requireValue.nextCursor,
      'c2',
    );
  });

  test('restarts without a cursor at the end of the list', () async {
    final repo = FakeReelsRepository([
      _page([1, 2], next: null),
      _page([1, 2, 3], next: 'c1'),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);

    await container.read(reelsFeedViewModelProvider.notifier).loadMore();

    // 커서가 없으니 다시 처음부터 받는다. 두 칸짜리 작은 피드는 한 바퀴 뒤 이어 붙는다.
    expect(repo.cursors, [null, null]);
    expect(_ids(container), ['p1', 'p2', 'p1', 'p2', 'p3']);
  });

  test('keeps the same list object when a page brings nothing new', () async {
    final repo = FakeReelsRepository([
      _page([1, 2], next: 'c1'),
      _page([2], next: 'c1'),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);
    final before = container
        .read(reelsFeedViewModelProvider)
        .requireValue
        .items;
    var emitted = 0;
    container.listen(reelsFeedViewModelProvider, (_, _) => emitted++);

    await container.read(reelsFeedViewModelProvider.notifier).loadMore();

    expect(
      identical(
        container.read(reelsFeedViewModelProvider).requireValue.items,
        before,
      ),
      isTrue,
    );
    expect(emitted, 0);
  });

  test('keeps swiping after the whole feed was seen', () async {
    final repo = FakeReelsRepository([
      _page([1, 2, 3, 4, 5, 6], next: null),
      // 서버는 한 바퀴를 다 봤다는 것을 알고 순환을 올려 처음부터 다시 준다.
      _page([1, 2, 3, 4, 5, 6], next: null),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);

    await container.read(reelsFeedViewModelProvider.notifier).loadMore();

    // 아직 지나지 않은 끝 네 칸(p3~p6)을 뺀 p1, p2가 새 세대로 이어 붙는다.
    expect(repo.cursors, [null, null]);
    final items = container.read(reelsFeedViewModelProvider).requireValue.items;
    expect(items.map((e) => e.postId), [
      'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p1', 'p2', //
    ]);
    // 같은 게시물이 두 번 나와도 등장마다 키가 다르다.
    expect(items.map((e) => e.key).toSet(), hasLength(8));
    expect(items[0].key, '0:p1');
    expect(items[6].key, '1:p1');
  });

  test(
    'does not repeat a reel the user has not reached yet on restart',
    () async {
      final repo = FakeReelsRepository([
        _page([1, 2, 3, 4, 5], next: null),
        _page([5, 4, 3, 2, 1], next: null),
      ]);
      final container = _container(repo);
      await container.read(reelsFeedViewModelProvider.future);

      await container.read(reelsFeedViewModelProvider.notifier).loadMore();

      // 끝 네 칸(p2~p5)과 같은 게시물은 받지 않는다. p1만 이어 붙는다.
      expect(_ids(container), ['p1', 'p2', 'p3', 'p4', 'p5', 'p1']);
      final ids = _ids(container);
      for (var i = 1; i < ids.length; i++) {
        expect(ids[i], isNot(ids[i - 1]), reason: '같은 칸이 바로 이어 나오면 안 된다');
      }
    },
  );

  test('still drops page-boundary overlap inside the same cycle', () async {
    final repo = FakeReelsRepository([
      _page([1, 2, 3], next: 'c1'),
      _page([3, 4], next: null),
      _page([4, 1, 2, 3, 4], next: 'c2'),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);
    final notifier = container.read(reelsFeedViewModelProvider.notifier);

    await notifier.loadMore();
    expect(_ids(container), ['p1', 'p2', 'p3', 'p4']);

    // 순환이 끝나 커서 없이 다시 받는다: 게시물이 넷뿐인 작은 피드라 바로 앞 칸(p4)만 피하고 이어 붙는다.
    await notifier.loadMore();
    expect(_ids(container), ['p1', 'p2', 'p3', 'p4', 'p1', 'p2', 'p3']);
  });

  test(
    'asks for the next cycle once the last cell view was recorded',
    () async {
      final repo = FakeReelsRepository([
        _page([1, 2], next: null),
        _page([1, 2, 3], next: null),
      ]);
      final container = _container(repo);
      await container.read(reelsFeedViewModelProvider.future);
      final items = container
          .read(reelsFeedViewModelProvider)
          .requireValue
          .items;

      container.read(reelsFeedViewModelProvider.notifier).onViewed(items.last);
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(repo.viewed, ['p2']);
      // 본 기록이 서버에 닿은 뒤 커서 없이 한 번 더 받는다(서버가 순환을 올린다).
      expect(repo.cursors, [null, null]);
      expect(_ids(container), ['p1', 'p2', 'p1', 'p2', 'p3']);
    },
  );

  test('does not ask again after a view while more pages remain', () async {
    final repo = FakeReelsRepository([
      _page([1, 2], next: 'c1'),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);
    final items = container.read(reelsFeedViewModelProvider).requireValue.items;

    container.read(reelsFeedViewModelProvider.notifier).onViewed(items.last);
    await Future<void>.delayed(Duration.zero);
    await Future<void>.delayed(Duration.zero);

    expect(repo.cursors, [null]);
  });

  test('keeps cycling a feed of three reels', () async {
    // 서버는 커서 없는 요청마다 같은 세 칸을 준다.
    final repo = FakeReelsRepository([
      _page([1, 2, 3], next: null),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);
    final notifier = container.read(reelsFeedViewModelProvider.notifier);

    await notifier.loadMore();
    expect(_ids(container), ['p1', 'p2', 'p3', 'p1', 'p2', 'p3']);

    // 또 한 바퀴: 끝 칸 p3 다음에 p1이 이어져 같은 칸이 연달아 나오지 않는다.
    await notifier.loadMore();
    final ids = _ids(container);
    expect(ids, hasLength(9));
    for (var i = 1; i < ids.length; i++) {
      expect(ids[i], isNot(ids[i - 1]));
    }
    final keys = container
        .read(reelsFeedViewModelProvider)
        .requireValue
        .items
        .map((e) => e.key);
    expect(keys.toSet(), hasLength(9));
    // 요청은 이어 받을 때마다 한 번이다.
    expect(repo.cursors, [null, null, null]);
  });

  test('keeps cycling a feed of one reel', () async {
    final repo = FakeReelsRepository([
      _page([1], next: null),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);
    final notifier = container.read(reelsFeedViewModelProvider.notifier);

    await notifier.loadMore();
    // 게시물이 하나뿐이면 같은 칸이 그대로 되풀이된다(새 등장 키로).
    expect(_ids(container), ['p1', 'p1']);
    await notifier.loadMore();
    expect(_ids(container), ['p1', 'p1', 'p1']);
    final keys = container
        .read(reelsFeedViewModelProvider)
        .requireValue
        .items
        .map((e) => e.key);
    expect(keys.toList(), ['0:p1', '1:p1', '2:p1']);
  });

  test(
    'sends one request per trigger when the server returns nothing new',
    () async {
      // 신고해 뺀 게시물만 돌려주는 서버: 받아도 붙일 것이 없다.
      final repo = FakeReelsRepository([
        _page([1, 2, 3, 4, 5], next: null),
        _page([2], next: null),
      ]);
      final container = _container(repo);
      await container.read(reelsFeedViewModelProvider.future);
      final notifier = container.read(reelsFeedViewModelProvider.notifier);
      notifier.remove('p2');
      var emitted = 0;
      container.listen(reelsFeedViewModelProvider, (_, _) => emitted++);

      await notifier.loadMore();
      await notifier.loadMore();

      expect(repo.cursors, [null, null, null]);
      expect(emitted, 0);
      expect(_ids(container), ['p1', 'p3', 'p4', 'p5']);
    },
  );

  test('ignores a second loadMore while one is running', () async {
    final gate = Completer<void>();
    final repo = _GatedRepo(gate);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);
    final notifier = container.read(reelsFeedViewModelProvider.notifier);

    final first = notifier.loadMore();
    final second = notifier.loadMore();
    gate.complete();
    await Future.wait([first, second]);

    expect(repo.fetches, 2);
    expect(_ids(container), ['p1', 'p2']);
  });

  test('keeps the list and stays quiet when loading more fails', () async {
    final repo = FakeReelsRepository([
      _page([1, 2], next: 'c1'),
      const ReelsFailure(),
    ]);
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);

    await container.read(reelsFeedViewModelProvider.notifier).loadMore();

    expect(_ids(container), ['p1', 'p2']);
    expect(container.read(reelsFeedViewModelProvider).hasError, isFalse);
  });

  test('turns a failed first load into an error and reload retries', () async {
    final repo = FakeReelsRepository([
      const ReelsFailure(),
      _page([1], next: null),
    ]);
    final container = _container(repo);

    await expectLater(
      container.read(reelsFeedViewModelProvider.future),
      throwsA(isA<ReelsFailure>()),
    );
    container.read(reelsFeedViewModelProvider.notifier).reload();
    await container.read(reelsFeedViewModelProvider.future);

    expect(_ids(container), ['p1']);
  });

  test(
    'drops a post reported from the public profile pager when returning to the feed',
    () async {
      final repo = FakeReelsRepository([
        _page([1, 2, 3], next: 'c1'),
        _page([3, 4, 5], next: 'c2'),
      ]);
      final container = _container(repo);
      await container.read(reelsFeedViewModelProvider.future);

      // 프로필 크게 보기의 신고 시트가 세션 목록에 남긴다. 피드가 아래에 가려져 있어도 바로 뺀다.
      container.read(reportedPostIdsProvider.notifier).add('p2');

      expect(_ids(container), ['p1', 'p3']);

      // 이어 받은 쪽에 같은 게시물이 또 와도 다시 넣지 않는다.
      await container.read(reelsFeedViewModelProvider.notifier).loadMore();
      expect(_ids(container), ['p1', 'p3', 'p4', 'p5']);
      container.read(reportedPostIdsProvider.notifier).add('p4');
      expect(_ids(container), ['p1', 'p3', 'p5']);
    },
  );

  test('does not receive a reported post the server still sends', () async {
    final repo = FakeReelsRepository([
      _page([1, 2, 3], next: null),
    ]);
    final container = ProviderContainer(
      overrides: [reelsRepositoryProvider.overrideWithValue(repo)],
    );
    addTearDown(container.dispose);
    container.read(reportedPostIdsProvider.notifier).add('p2');
    container.listen(reelsFeedViewModelProvider, (_, _) {});

    await container.read(reelsFeedViewModelProvider.future);

    expect(_ids(container), ['p1', 'p3']);
  });

  test('records a view and ignores a failure of the record', () async {
    final repo = FakeReelsRepository([
      _page([1]),
    ])..recordViewError = const ReelsFailure();
    final container = _container(repo);
    await container.read(reelsFeedViewModelProvider.future);

    container.read(reelsFeedViewModelProvider.notifier).onViewed(videoReel(1));
    await Future<void>.delayed(Duration.zero);

    expect(repo.viewed, ['p1']);
  });

  test(
    'removes a reported reel and does not bring it back on a restart',
    () async {
      final repo = FakeReelsRepository([
        _page([1, 2, 3], next: null),
        _page([1, 2, 3, 4], next: null),
      ]);
      final container = _container(repo);
      await container.read(reelsFeedViewModelProvider.future);

      container.read(reelsFeedViewModelProvider.notifier).remove('p2');
      expect(_ids(container), ['p1', 'p3']);

      await container.read(reelsFeedViewModelProvider.notifier).loadMore();
      // 신고한 p2는 한 바퀴가 다시 시작돼도 돌아오지 않는다.
      expect(_ids(container), ['p1', 'p3', 'p1', 'p3', 'p4']);
    },
  );
}

/// 두 번째 요청부터 [gate]가 끝날 때까지 기다리는 저장소.
class _GatedRepo extends FakeReelsRepository {
  _GatedRepo(this.gate)
    : super([
        _page([1], next: 'c1'),
        _page([2], next: 'c2'),
      ]);

  final Completer<void> gate;
  int fetches = 0;

  @override
  Future<ReelsPage> fetch({String? cursor}) async {
    fetches++;
    if (fetches > 1) await gate.future;
    return super.fetch(cursor: cursor);
  }
}

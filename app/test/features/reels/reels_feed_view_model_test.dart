import 'dart:async';

import 'package:cora/features/reels/domain/reels_repository.dart';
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

    // 커서가 없으니 다시 처음부터 받고, 이미 있는 칸은 버린다.
    expect(repo.cursors, [null, null]);
    expect(_ids(container), ['p1', 'p2', 'p3']);
  });

  test('keeps the same list object when a page brings nothing new', () async {
    final repo = FakeReelsRepository([
      _page([1, 2], next: null),
      _page([1, 2], next: null),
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
      expect(_ids(container), ['p1', 'p3', 'p4']);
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

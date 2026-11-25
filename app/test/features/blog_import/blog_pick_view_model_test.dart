import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_photo_import.dart';
import 'package:cora/features/blog_import/presentation/viewmodels/blog_pick_view_model.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_blog_import_repository.dart';

ProviderContainer _container(FakeBlogImportRepository repo) {
  final container = ProviderContainer(
    overrides: [
      currentUserIdProvider.overrideWithValue('user-1'),
      blogImportRepositoryProvider.overrideWithValue(repo),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

/// 남은 칸 [slots]로 가져오기 화면의 VM을 열고 첫 목록까지 기다린다.
Future<(ProviderContainer, BlogPickViewModel)> _open(
  FakeBlogImportRepository repo, {
  int slots = 2,
}) async {
  final container = _container(repo);
  final provider = blogPickViewModelProvider(slots);
  container.listen(provider, (_, _) {});
  await container
      .read(provider.future)
      .catchError((Object _) => const BlogPickState(posts: [], limit: 0));
  return (container, container.read(provider.notifier));
}

BlogPickState _state(ProviderContainer c, {int slots = 2}) =>
    c.read(blogPickViewModelProvider(slots)).requireValue;

void main() {
  test('loads posts and keeps nothing picked at first', () async {
    final repo = FakeBlogImportRepository(verified: true);
    final (c, _) = await _open(repo, slots: 2);

    final s = _state(c);
    expect(repo.listCalls, 1);
    expect(s.posts.map((p) => p.title), ['견본 글 하나', '견본 글 둘', '견본 글 셋']);
    expect(s.limit, 2);
    expect(s.picked, isEmpty);
    expect(s.rightsConfirmed, isFalse);
    expect(s.canAdd, isFalse);
  });

  test('picks photos in order up to the remaining slots', () async {
    final repo = FakeBlogImportRepository(verified: true);
    final (c, vm) = await _open(repo, slots: 2);
    final two = _state(c).posts[1];
    final three = _state(c).posts[2];

    expect(vm.toggle(three, three.imageUrls[2]), BlogPickToggle.picked);
    expect(vm.toggle(two, two.imageUrls[0]), BlogPickToggle.picked);

    final s = _state(c);
    expect(s.picked, [
      BlogPhotoPick(postLink: three.link, imageUrl: three.imageUrls[2]),
      BlogPhotoPick(postLink: two.link, imageUrl: two.imageUrls[0]),
    ]);
    expect(s.orderOf(three.link, three.imageUrls[2]), 1);
    expect(s.orderOf(two.link, two.imageUrls[0]), 2);

    // 고른 것을 다시 누르면 빠지고 뒤의 번호가 당겨진다.
    expect(vm.toggle(three, three.imageUrls[2]), BlogPickToggle.unpicked);
    expect(_state(c).orderOf(two.link, two.imageUrls[0]), 1);
  });

  test('shows the limit message past the remaining slots', () async {
    final repo = FakeBlogImportRepository(verified: true);
    final (c, vm) = await _open(repo, slots: 1);
    final three = _state(c, slots: 1).posts[2];

    expect(vm.toggle(three, three.imageUrls[0]), BlogPickToggle.picked);
    expect(vm.toggle(three, three.imageUrls[1]), BlogPickToggle.limitReached);
    expect(_state(c, slots: 1).picked, hasLength(1));
  });

  test('keeps add disabled until rights are confirmed', () async {
    final repo = FakeBlogImportRepository(verified: true);
    final (c, vm) = await _open(repo);
    final two = _state(c).posts[1];

    vm.toggle(two, two.imageUrls[0]);
    expect(_state(c).canAdd, isFalse);
    expect(await vm.importPicked(), isNull);
    expect(repo.imported, isEmpty);

    vm.setRightsConfirmed(true);
    expect(_state(c).canAdd, isTrue);
    vm.setRightsConfirmed(false);
    expect(_state(c).canAdd, isFalse);
  });

  test('returns drafts and failed photos after import', () async {
    final repo = FakeBlogImportRepository(verified: true);
    final (c, vm) = await _open(repo);
    final two = _state(c).posts[1];
    final three = _state(c).posts[2];
    repo.failingImageUrls = {three.imageUrls[3]};

    vm.toggle(two, two.imageUrls[1]);
    vm.toggle(three, three.imageUrls[3]);
    vm.setRightsConfirmed(true);
    final result = await vm.importPicked();

    expect(repo.imported.single, [
      BlogPhotoPick(postLink: two.link, imageUrl: two.imageUrls[1]),
      BlogPhotoPick(postLink: three.link, imageUrl: three.imageUrls[3]),
    ]);
    expect(repo.rights.single, isTrue);
    expect(result, isNotNull);
    expect(result!.failedCount, 1);
    expect(result.drafts, hasLength(1));
    final draft = result.drafts.single;
    expect(draft.source, FeaturedPostSource.naverBlog);
    expect(draft.caption, '견본 글 둘');
    expect(draft.sourceUrl, two.link);
  });

  test('stays on the screen when every picked photo failed', () async {
    final repo = FakeBlogImportRepository(verified: true);
    final (c, vm) = await _open(repo);
    final two = _state(c).posts[1];
    repo.failingImageUrls = {...two.imageUrls};

    vm.toggle(two, two.imageUrls[0]);
    vm.toggle(two, two.imageUrls[1]);
    vm.setRightsConfirmed(true);

    expect(await vm.importPicked(), isNull);
    expect(_state(c).error, '사진 2장은 가져오지 못했어요.');
    expect(_state(c).busy, isFalse);
  });

  test('exposes the rate limit state on 429', () async {
    final repo = FakeBlogImportRepository(verified: true)
      ..listFailure = const BlogImportFailure(
        BlogImportFailureKind.rateLimited,
        message: '잠시 뒤에 다시 불러와 주세요.',
      );
    final (c, _) = await _open(repo);

    final async = c.read(blogPickViewModelProvider(2));
    expect(async.hasError, isTrue);
    expect(BlogPickViewModel.errorText(async.error!), '잠시 뒤에 다시 불러와 주세요.');

    // 가져오기의 429도 같은 문구로 아래에 보인다.
    repo.listFailure = null;
    c.invalidate(blogPickViewModelProvider(2));
    await c.read(blogPickViewModelProvider(2).future);
    final vm = c.read(blogPickViewModelProvider(2).notifier);
    final two = _state(c).posts[1];
    repo.importFailure = const BlogImportFailure(
      BlogImportFailureKind.rateLimited,
    );
    vm.toggle(two, two.imageUrls[0]);
    vm.setRightsConfirmed(true);
    expect(await vm.importPicked(), isNull);
    expect(_state(c).error, '잠시 뒤에 다시 불러와 주세요.');
  });

  test('maps load failures to the rss texts', () {
    expect(
      BlogPickViewModel.errorText(
        const BlogImportFailure(BlogImportFailureKind.server),
      ),
      '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    );
    expect(
      BlogPickViewModel.errorText(
        const BlogImportFailure(BlogImportFailureKind.network),
      ),
      '연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.',
    );
    expect(
      BlogPickViewModel.errorText(
        const BlogImportFailure(
          BlogImportFailureKind.other,
          message: '블로그 본인 확인을 먼저 해 주세요.',
        ),
      ),
      '블로그 본인 확인을 먼저 해 주세요.',
    );
  });

  test('ignores photos of a post without a title', () async {
    final repo = FakeBlogImportRepository(
      verified: true,
      posts: [blogPost('201', title: '  \n ', photos: 2)],
    );
    final (c, vm) = await _open(repo);
    final post = _state(c).posts.single;

    expect(vm.toggle(post, post.imageUrls[0]), BlogPickToggle.ignored);
    expect(_state(c).picked, isEmpty);
  });

  test('ignores photos whose preview host is not allowed', () async {
    final repo = FakeBlogImportRepository(
      verified: true,
      posts: [
        blogPost(
          '301',
          imageUrls: ['https://evil.example/a.jpg', blogPhoto('301', 1)],
        ),
      ],
    );
    final (c, vm) = await _open(repo);
    final post = _state(c).posts.single;

    expect(vm.toggle(post, post.imageUrls[0]), BlogPickToggle.ignored);
    expect(vm.toggle(post, post.imageUrls[1]), BlogPickToggle.picked);
  });
}

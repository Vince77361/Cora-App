import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_network_photo.dart';
import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/domain/featured_posts_repository.dart';
import 'package:cora/features/featured_posts/presentation/pages/featured_posts_page.dart';
import 'package:cora/features/featured_posts/presentation/viewmodels/featured_posts_view_model.dart';
import 'package:cora/features/instagram_connect/presentation/viewmodels/instagram_connect_view_model.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../blog_import/fake_blog_import_repository.dart';
import '../instagram_connect/fake_instagram_repository.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_featured_posts_repository.dart';

const _noBlogId = '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.';

Future<void> _open(
  WidgetTester tester, {
  FakeFeaturedPostsRepository? posts,
  FakeBlogImportRepository? blog,
}) async {
  await pumpCreatorApp(
    tester,
    instagram: FakeInstagramRepository(),
    overrides: [
      featuredPostsRepositoryProvider.overrideWithValue(
        posts ?? FakeFeaturedPostsRepository(),
      ),
      blogImportRepositoryProvider.overrideWithValue(
        blog ?? FakeBlogImportRepository(),
      ),
    ],
  );
  routerOf(tester).push(AppRoutes.creatorFeaturedPosts);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the blog pick row under the existing two', (tester) async {
    await _open(tester);

    expect(find.text('블로그에서 고르기'), findsOneWidget);
    final instagram = tester.getTopLeft(find.text('인스타에서 고르기'));
    final gallery = tester.getTopLeft(find.text('사진첩에서 올리기'));
    final blog = tester.getTopLeft(find.text('블로그에서 고르기'));
    expect(instagram.dy, lessThan(gallery.dy));
    expect(gallery.dy, lessThan(blog.dy));
  });

  testWidgets('asks for a blog id when none is set', (tester) async {
    final blog = FakeBlogImportRepository()
      ..startFailure = const BlogImportFailure(
        BlogImportFailureKind.noBlogId,
        message: _noBlogId,
      );
    await _open(tester, blog: blog);

    await tester.tap(find.text('블로그에서 고르기'));
    await tester.pumpAndSettle();

    expect(find.text(_noBlogId), findsOneWidget);
    // 화면 맨 아래 글자 링크와 시트의 단추, 둘 다 같은 곳(C1 고치기)으로 간다.
    final sheetEdit = find.descendant(
      of: find.byType(BottomSheet),
      matching: find.text('프로필 고치기'),
    );
    expect(sheetEdit, findsOneWidget);
    expect(topPath(tester), AppRoutes.creatorFeaturedPosts);

    await tester.tap(sheetEdit);
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorProfileSetup);
  });

  testWidgets('toasts when the blog check cannot be reached, every time', (
    tester,
  ) async {
    final blog = FakeBlogImportRepository()
      ..startFailure = const BlogImportFailure(BlogImportFailureKind.server);
    await _open(tester, blog: blog);

    await tester.tap(find.text('블로그에서 고르기'));
    await tester.pumpAndSettle();

    // 토스트로만 뜨고 단추 위 본문에는 남지 않는다.
    expect(find.text('가져오지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(FeaturedPostsPage),
        matching: find.text('가져오지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );
    expect(topPath(tester), AppRoutes.creatorFeaturedPosts);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('가져오지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(find.text('블로그에서 고르기'));
    await tester.pumpAndSettle();
    expect(find.text('가져오지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('opens verification for an unverified blog', (tester) async {
    final blog = FakeBlogImportRepository();
    await _open(tester, blog: blog);

    await tester.tap(find.text('블로그에서 고르기'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorBlogVerify);
    expect(find.text('블로그 본인 확인'), findsOneWidget);
    expect(find.text('CORA-AB12CD'), findsOneWidget);
  });

  testWidgets('opens verification from the blog replace row of the sheet', (
    tester,
  ) async {
    await _open(
      tester,
      posts: FakeFeaturedPostsRepository(posts: [savedPost(1)]),
    );

    await tester.tap(find.text('게시물 1'));
    await tester.pumpAndSettle();
    expect(find.text('블로그에서 골라 교체'), findsOneWidget);
    await tester.tap(find.text('블로그에서 골라 교체'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorBlogVerify);
  });

  testWidgets('goes to the pick screen for a verified blog', (tester) async {
    // 가져오기 화면은 다음 작업이 라우터에 올린다. 여기서는 확인된 블로그면 그 경로로 가려는 것만 고정한다.
    final blog = FakeBlogImportRepository(verified: true);
    await _open(tester, blog: blog);

    final vm = containerOf(
      tester,
    ).read(featuredPostsViewModelProvider.notifier);
    final entry = await vm.blogEntry();

    expect(entry, BlogEntry.pick);
    expect(FeaturedPostsPage.routeFor(entry!), AppRoutes.creatorBlogPick);
    expect(
      FeaturedPostsPage.routeFor(BlogEntry.verify),
      AppRoutes.creatorBlogVerify,
    );
    expect(FeaturedPostsPage.routeFor(BlogEntry.needsBlogId), isNull);
  });

  testWidgets('shows the blog badge on a naver blog post', (tester) async {
    await _open(
      tester,
      posts: FakeFeaturedPostsRepository(
        posts: [
          savedPost(1, source: FeaturedPostSource.naverBlog),
          savedPost(2, source: FeaturedPostSource.gallery),
        ],
      ),
    );

    expect(find.text('블로그'), findsOneWidget);
    expect(find.text('사진첩'), findsOneWidget);
  });

  testWidgets('keeps the existing texts unchanged', (tester) async {
    await _open(
      tester,
      posts: FakeFeaturedPostsRepository(posts: [savedPost(1), savedPost(2)]),
    );

    expect(find.text('대표 게시물'), findsOneWidget);
    expect(find.text('2 / 3'), findsOneWidget);
    expect(find.text('광고주에게 가장 먼저 보여요. 최대 3개, 언제든 바꿀 수 있어요.'), findsOneWidget);
    expect(find.text('꾹 눌러 끌면 순서를 바꿀 수 있어요'), findsOneWidget);
    expect(find.text('인스타에서 고르기'), findsOneWidget);
    expect(find.text('사진첩에서 올리기'), findsOneWidget);
    expect(find.text('프로필 고치기'), findsOneWidget);
    expect(find.text('인스타'), findsNWidgets(2));

    await tester.tap(find.text('게시물 2'));
    await tester.pumpAndSettle();
    expect(find.text('2번 게시물'), findsOneWidget);
    expect(find.text('다른 게시물로 바꾸거나 순서를 옮겨요.'), findsOneWidget);
    expect(find.text('인스타에서 골라 교체'), findsOneWidget);
    expect(find.text('사진첩에서 골라 교체'), findsOneWidget);
    expect(find.text('맨 앞으로 보내기'), findsOneWidget);
    expect(find.text('대표 게시물에서 빼기'), findsOneWidget);
    // 새 줄은 기존 두 교체 줄 아래에 놓인다.
    expect(
      tester.getTopLeft(find.text('사진첩에서 골라 교체')).dy,
      lessThan(tester.getTopLeft(find.text('블로그에서 골라 교체')).dy),
    );
  });

  testWidgets('brings picked blog photos back to the featured posts screen', (
    tester,
  ) async {
    final posts = FakeFeaturedPostsRepository(posts: [savedPost(1)]);
    final blog = FakeBlogImportRepository(verified: true)
      ..failingImageUrls = {blogPhoto('103', 1)};
    await _open(tester, posts: posts, blog: blog);

    await tester.tap(find.text('블로그에서 고르기'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorBlogPick);
    // 대표 게시물 1개 → 남은 칸 2.
    expect(find.text('0 / 2개 고름'), findsOneWidget);

    await tester.tap(find.byType(CoraNetworkPhoto).at(1)); // 글 둘 2번째
    await tester.pump();
    await tester.tap(find.byType(CoraNetworkPhoto).at(2)); // 글 셋 1번째(실패)
    await tester.pump();
    await tester.tap(find.text('내가 찍었거나 써도 되는 사진이에요'));
    await tester.pump();
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
    expect(find.text('2 / 3'), findsOneWidget);
    expect(find.text('블로그'), findsOneWidget);
    // 가져오지 못한 사진 수는 토스트로만 알린다.
    expect(find.text('사진 1장은 가져오지 못했어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(FeaturedPostsPage),
        matching: find.text('사진 1장은 가져오지 못했어요.'),
      ),
      findsNothing,
    );
    await tester.pump(const Duration(seconds: 4));

    await tester.tap(find.text('저장하기'));
    await tester.pumpAndSettle();
    final saved = posts.saved.single;
    expect(saved, hasLength(2));
    expect(saved.last.source, FeaturedPostSource.naverBlog);
    expect(saved.last.caption, '견본 글 둘');
    expect(saved.last.sourceUrl, 'https://blog.naver.com/min_daily/102');
  });

  testWidgets('passes the pick result through verification', (tester) async {
    final blog = FakeBlogImportRepository()..foundOnCheck = true;
    await _open(tester, blog: blog);

    await tester.tap(find.text('블로그에서 고르기'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorBlogVerify);
    await tester.tap(find.text('확인하기'));
    await tester.pumpAndSettle(const Duration(seconds: 2));
    expect(topPath(tester), AppRoutes.creatorBlogPick);
    expect(find.text('0 / 3개 고름'), findsOneWidget);

    await tester.tap(find.byType(CoraNetworkPhoto).first);
    await tester.pump();
    await tester.tap(find.text('내가 찍었거나 써도 되는 사진이에요'));
    await tester.pump();
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
    expect(find.text('1 / 3'), findsOneWidget);
    expect(find.text('블로그'), findsOneWidget);
    expect(find.textContaining('가져오지 못했어요'), findsNothing);
  });

  testWidgets('replaces a row with one blog photo', (tester) async {
    await _open(
      tester,
      posts: FakeFeaturedPostsRepository(posts: [savedPost(1), savedPost(2)]),
      blog: FakeBlogImportRepository(verified: true),
    );

    await tester.tap(find.text('게시물 1'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('블로그에서 골라 교체'));
    await tester.pumpAndSettle();
    expect(find.text('0 / 1개 고름'), findsOneWidget);

    await tester.tap(find.byType(CoraNetworkPhoto).first);
    await tester.pump();
    await tester.tap(find.text('내가 찍었거나 써도 되는 사진이에요'));
    await tester.pump();
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(find.text('2 / 3'), findsOneWidget);
    expect(find.text('블로그'), findsOneWidget);
    expect(find.text('게시물 1'), findsNothing);
    expect(find.text('게시물 2'), findsOneWidget);
  });

  testWidgets(
    'keeps the how-to line above the blog row for a personal account',
    (tester) async {
      await _open(tester);
      containerOf(
        tester,
      ).read(instagramPersonalAccountProvider.notifier).mark();
      await tester.pumpAndSettle();

      final gallery = tester.getTopLeft(find.text('사진첩에서 올리기')).dy;
      final howTo = tester.getTopLeft(find.text('프로페셔널 계정으로 바꾸는 방법')).dy;
      final blog = tester.getTopLeft(find.text('블로그에서 고르기')).dy;
      expect(gallery, lessThan(howTo));
      expect(howTo, lessThan(blog));
    },
  );
}

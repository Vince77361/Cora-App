import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_step_header.dart';
import 'package:cora/features/blog_import/presentation/blog_import_text.dart';
import 'package:cora/features/blog_import/presentation/pages/blog_verify_page.dart'
    as real;
import 'package:cora/features/creator_profile/presentation/creator_profile_text.dart';
import 'package:cora/features/creator_public_profile/presentation/creator_public_profile_text.dart';
import 'package:cora/features/demo/demo_app.dart';
import 'package:cora/features/demo/demo_paths.dart';
import 'package:cora/features/demo/demo_role.dart';
import 'package:cora/features/demo/demo_router.dart';
import 'package:cora/features/demo/shared/demo_collab_rules.dart';
import 'package:cora/features/demo/shared/demo_delivery.dart';
import 'package:cora/features/demo/shared/demo_discovery_profile.dart';
import 'package:cora/features/demo/shared/demo_ui.dart';
import 'package:cora/features/discovery/presentation/creator_discovery_text.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/presentation/featured_posts_text.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// 11/23 회의 (나) 탐색·프로필 묶음이 시연 화면에 보이는지 확인한다: 08 가게 짝 카드와 D2, E6 활동 지역(전국)·
/// 소개 글자 수·블로그 칸, 대표 게시물 → 블로그 본인 확인 → 블로그에서 가져오기, 사장님이 보는 크리에이터 프로필.
Future<void> _loadFonts() async {
  final loader = FontLoader('NotoSansKR');
  for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
    loader.addFont(rootBundle.load('assets/fonts/NotoSansKR-$w.otf'));
  }
  await loader.load();
}

void main() {
  setUpAll(_loadFonts);
  // 역할과 시연 값들은 전역이라 테스트마다 처음으로 돌린다.
  setUp(() {
    demoRole.value = null;
    demoRedirectFallbacks.clear();
    resetDemoDelivery();
    resetDemoReservation();
    resetDemoDiscoveryProfile();
  });
  tearDown(() {
    demoRole.value = null;
    resetDemoDiscoveryProfile();
  });

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 800));
  }

  Future<void> open(
    WidgetTester tester,
    DemoRole? role,
    String path, {
    ThemeMode mode = ThemeMode.light,
  }) async {
    tester.view.physicalSize = const Size(390, 844) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    demoRole.value = role;
    await tester.pumpWidget(const SizedBox.shrink());
    if (mode == ThemeMode.light) {
      await tester.pumpWidget(const DemoApp());
    } else {
      await tester.pumpWidget(
        MaterialApp.router(
          theme: coraLightTheme,
          darkTheme: coraDarkTheme,
          themeMode: mode,
          routerConfig: demoRouter,
        ),
      );
    }
    demoRouter.go(path);
    await settle(tester);
  }

  List<String> stack() => [
    for (final m in demoRouter.routerDelegate.currentConfiguration.matches)
      m.matchedLocation,
  ];
  String path() => stack().last;

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await settle(tester);
  }

  /// 08 아래 버튼(넘기기·보류·관심 있어요)은 그림 버튼이라 접근성 이름으로 찾는다.
  Finder deckButton(String label) => find.byWidgetPredicate(
    (w) => w is Semantics && w.properties.label == label,
  );

  Finder half(String id) => find.byKey(ValueKey('demo-pair-half-$id'));

  /// 08에서 첫 카드(모아 스튜디오 캠페인)를 넘겨 짝 카드를 맨 위에 올린다.
  Future<void> openPair(WidgetTester tester) async {
    await open(tester, DemoRole.creator, DemoPaths.creatorDiscover);
    await tester.tap(deckButton('넘기기'));
    await settle(tester);
  }

  group('creator 08 store pair card', () {
    testWidgets('pair card shows both stores under the pair badge', (
      tester,
    ) async {
      await openPair(tester);
      expect(half('ramen'), findsOneWidget);
      expect(half('cafe'), findsOneWidget);
      expect(find.text(CreatorDiscoveryTexts.pairBadge), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('모퉁이 카페'), findsOneWidget);
      expect(find.text('식사권 + 조회수 수당'), findsOneWidget);
      expect(find.text('음료권 + 3만 원'), findsOneWidget);
    });

    testWidgets('tapping a half opens D2 for that store', (tester) async {
      await openPair(tester);
      await tester.tap(half('cafe'));
      await settle(tester);
      expect(path(), DemoPaths.storeView);
      expect(find.text('모퉁이 카페'), findsOneWidget);
      expect(find.text('카페, 성수동'), findsOneWidget);
      expect(find.text(DemoStores.cafe.reward), findsOneWidget);
      // 캔버스의 라멘 소개 글은 다른 가게에 보이지 않는다.
      expect(find.textContaining('라멘집이에요'), findsNothing);

      // D2를 다른 길로 다시 열면 캔버스 그대로 한그릇 라멘이다(짝 카드의 값은 한 번만 쓴다).
      demoRouter.go(DemoPaths.storeView);
      await settle(tester);
      expect(find.text('한그릇 라멘'), findsOneWidget);
    });

    testWidgets('tapping the ramen half opens the canvas D2', (tester) async {
      await openPair(tester);
      await tester.tap(half('ramen'));
      await settle(tester);
      expect(path(), DemoPaths.storeView);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('식사권 40,000원 · 2인 + 조회수 수당'), findsOneWidget);
    });

    testWidgets('pass button passes both stores at once', (tester) async {
      await openPair(tester);
      await tester.tap(deckButton('넘기기'));
      await settle(tester);
      expect(half('ramen'), findsNothing);
      expect(half('cafe'), findsNothing);
      expect(find.text('넘겼어요. 브랜드에는 알리지 않아요.'), findsOneWidget);
      expect(find.text('결 리빙'), findsWidgets);
    });

    testWidgets('left swipe passes both stores at once', (tester) async {
      await openPair(tester);
      await tester.timedDrag(
        half('ramen'),
        const Offset(-220, 0),
        const Duration(milliseconds: 300),
      );
      await settle(tester);
      expect(half('ramen'), findsNothing);
      expect(half('cafe'), findsNothing);
    });

    testWidgets('heart and save buttons keep the pair and show the hint', (
      tester,
    ) async {
      await openPair(tester);
      await tester.tap(deckButton('관심 있어요'));
      await settle(tester);
      expect(find.text(CreatorDiscoveryTexts.pairPickHint), findsOneWidget);
      expect(half('ramen'), findsOneWidget);
      expect(half('cafe'), findsOneWidget);

      await tester.tap(deckButton('보류'));
      await settle(tester);
      expect(find.text(CreatorDiscoveryTexts.pairPickHint), findsOneWidget);
      expect(half('cafe'), findsOneWidget);
    });

    testWidgets('right and up swipes keep the pair and show the hint', (
      tester,
    ) async {
      await openPair(tester);
      await tester.timedDrag(
        half('ramen'),
        const Offset(220, 0),
        const Duration(milliseconds: 300),
      );
      await settle(tester);
      expect(find.text(CreatorDiscoveryTexts.pairPickHint), findsOneWidget);
      expect(half('ramen'), findsOneWidget);
      expect(half('cafe'), findsOneWidget);

      await tester.timedDrag(
        half('ramen'),
        const Offset(0, -220),
        const Duration(milliseconds: 300),
      );
      await settle(tester);
      expect(find.text(CreatorDiscoveryTexts.pairPickHint), findsOneWidget);
      expect(half('cafe'), findsOneWidget);
    });
  });

  group('creator E6 profile edit', () {
    Finder regionTile() =>
        find.byKey(const ValueKey('demo-edit-profile-region'));

    testWidgets('nationwide hides the district field and a province shows it', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.editProfile);
      expect(find.text('서울특별시'), findsOneWidget);
      expect(find.text('구·군 (선택)'), findsOneWidget);
      expect(find.text(CreatorProfileText.sigunguHint), findsOneWidget);

      await tester.tap(regionTile());
      await settle(tester);
      expect(find.text(CreatorProfileText.nationwideRow), findsOneWidget);
      await tapText(tester, CreatorProfileText.nationwideRow);
      expect(find.text(CreatorProfileText.nationwideValue), findsOneWidget);
      expect(find.text('구·군 (선택)'), findsNothing);

      await tester.tap(regionTile());
      await settle(tester);
      await tapText(tester, '부산광역시');
      expect(find.text('부산광역시'), findsOneWidget);
      expect(find.text('구·군 (선택)'), findsOneWidget);
      expect(find.text(CreatorProfileText.nationwideValue), findsNothing);
    });

    testWidgets('bio shows the counter and stops at 100 characters', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.editProfile);
      const bio = '같은 옷을 여러 방식으로 입어봐요. 출근룩과 주말룩을 주로 올려요.';
      expect(
        find.text(CreatorProfileText.bioCounter(bio.characters.length)),
        findsOneWidget,
      );
      expect(find.text(CreatorProfileText.blogLabel), findsOneWidget);

      await tester.enterText(find.text(bio), '가' * 120);
      await tester.pump();
      expect(find.text(CreatorProfileText.bioCounter(100)), findsOneWidget);
    });
  });

  group('creator featured posts and blog import', () {
    testWidgets('B2 opens featured posts with two posts and three sources', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.profile);
      await tester.tap(
        find.byKey(const ValueKey('demo-profile-featured-posts')),
      );
      await settle(tester);
      expect(path(), DemoPaths.featuredPosts);
      expect(find.text(FeaturedPostsText.counter(2)), findsOneWidget);
      expect(find.text(FeaturedPostsText.badgeInstagram), findsOneWidget);
      expect(find.text(FeaturedPostsText.badgeGallery), findsOneWidget);
      expect(find.text(FeaturedPostsText.fromInstagram), findsOneWidget);
      expect(find.text(FeaturedPostsText.fromGallery), findsOneWidget);
      expect(find.text(FeaturedPostsText.fromBlog), findsOneWidget);

      // 게시물 칸이 길어 맨 아래 글자 링크는 스크롤해야 보인다(실제 앱과 같다).
      await tester.ensureVisible(find.text(FeaturedPostsText.editProfile));
      await settle(tester);
      await tapText(tester, FeaturedPostsText.editProfile);
      expect(path(), DemoPaths.editProfile);
    });

    testWidgets('blog verify then pick adds a post badged as blog', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.profile);
      demoRouter.push(DemoPaths.featuredPosts);
      await settle(tester);

      await tapText(tester, FeaturedPostsText.fromBlog);
      expect(path(), DemoPaths.blogVerify);
      expect(find.text(demoBlogCode), findsOneWidget);
      expect(find.text(BlogImportText.blogAddress(demoBlogId)), findsOneWidget);
      expect(find.text(BlogImportText.step1), findsOneWidget);

      await tapText(tester, BlogImportText.check);
      expect(find.text(BlogImportText.notFound), findsOneWidget);
      await tapText(tester, BlogImportText.check);
      expect(find.text(BlogImportText.verified), findsOneWidget);
      await tester.pump(real.BlogVerifyPage.verifiedPause);
      await settle(tester);
      expect(path(), DemoPaths.blogPick);
      // 확인 화면은 가져오기 화면으로 바뀌었다.
      expect(stack(), isNot(contains(DemoPaths.blogVerify)));
      expect(find.text(FeaturedPostsText.pickCounter(0, 1)), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('demo-blog-photo-0-0')));
      await settle(tester);
      expect(find.text(FeaturedPostsText.pickCounter(1, 1)), findsOneWidget);
      // 남은 칸이 하나라 두 번째 사진은 한도 안내만 뜬다.
      await tester.tap(find.byKey(const ValueKey('demo-blog-photo-1-0')));
      await settle(tester);
      expect(find.text(FeaturedPostsText.pickLimit(1)), findsOneWidget);
      expect(find.text(FeaturedPostsText.pickCounter(1, 1)), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));

      // 권리 체크 전에는 추가할 수 없다.
      await tapText(tester, FeaturedPostsText.pickAdd);
      expect(path(), DemoPaths.blogPick);
      await tapText(tester, BlogImportText.rightsCheck);
      await tapText(tester, FeaturedPostsText.pickAdd);

      expect(path(), DemoPaths.featuredPosts);
      expect(find.text(FeaturedPostsText.counter(3)), findsOneWidget);
      expect(find.text(FeaturedPostsText.badgeBlog), findsOneWidget);
      expect(find.text(FeaturedPostsText.save), findsOneWidget);
      // 3 / 3이면 고르기 줄이 없다(실제 앱과 같다).
      expect(find.text(FeaturedPostsText.fromBlog), findsNothing);

      await tapText(tester, FeaturedPostsText.save);
      expect(path(), DemoPaths.profile);
      expect(find.text(FeaturedPostsText.counter(3)), findsOneWidget);
    });

    testWidgets('after verifying, blog entry opens the pick screen directly', (
      tester,
    ) async {
      demoBlogVerified.value = true;
      await open(tester, DemoRole.creator, DemoPaths.featuredPosts);
      await tapText(tester, FeaturedPostsText.fromBlog);
      expect(path(), DemoPaths.blogPick);
    });
  });

  group('featured posts leave flow', () {
    final blogPost = DemoPost(
      asset: DemoImages.minCloset,
      source: FeaturedPostSource.naverBlog,
      caption: demoBlogPosts.first.title,
    );

    /// B2 위에 대표 게시물을 열고, 블로그 한 장을 더해 저장하지 않은 바뀜을 만든다.
    Future<void> openDirty(WidgetTester tester) async {
      await open(tester, DemoRole.creator, DemoPaths.profile);
      demoRouter.push(DemoPaths.featuredPosts);
      await settle(tester);
      demoAddBlogPosts([blogPost]);
      await settle(tester);
      expect(find.text(FeaturedPostsText.counter(3)), findsOneWidget);
    }

    Future<void> tapHeaderBack(WidgetTester tester) async {
      await tester.tap(find.byType(CoraBackButton));
      await settle(tester);
    }

    testWidgets('back without changes leaves without asking', (tester) async {
      await open(tester, DemoRole.creator, DemoPaths.profile);
      demoRouter.push(DemoPaths.featuredPosts);
      await settle(tester);
      await tapHeaderBack(tester);
      expect(path(), DemoPaths.profile);
      expect(find.text(FeaturedPostsText.leaveAsk), findsNothing);
    });

    testWidgets('back with changes asks and discard reverts them', (
      tester,
    ) async {
      await openDirty(tester);
      await tapHeaderBack(tester);
      expect(path(), DemoPaths.featuredPosts);
      expect(find.text(FeaturedPostsText.leaveAsk), findsOneWidget);

      await tapText(tester, FeaturedPostsText.leaveDiscard);
      expect(path(), DemoPaths.profile);
      expect(demoFeaturedPosts.value, same(demoFeaturedSaved.value));
      // B2 줄은 저장한 개수다.
      expect(find.text(FeaturedPostsText.counter(2)), findsOneWidget);
    });

    testWidgets('back with changes asks and save keeps them', (tester) async {
      await openDirty(tester);
      await tapHeaderBack(tester);
      await tapText(tester, FeaturedPostsText.save);
      expect(path(), DemoPaths.profile);
      expect(demoFeaturedSaved.value, hasLength(3));
      expect(find.text(FeaturedPostsText.counter(3)), findsOneWidget);
    });

    testWidgets('system back with changes asks before leaving', (tester) async {
      await openDirty(tester);
      await tester.binding.handlePopRoute();
      await settle(tester);
      expect(path(), DemoPaths.featuredPosts);
      expect(find.text(FeaturedPostsText.leaveAsk), findsOneWidget);
    });
  });

  group('demo resets', () {
    /// 이 묶음의 시연 값을 모두 처음과 다르게 바꿔 둔다.
    void dirtyAll() {
      demoBlogVerified.value = true;
      demoFeaturedPosts.value = [
        ...demoInitialFeaturedPosts,
        DemoPost(
          asset: DemoImages.minCloset,
          source: FeaturedPostSource.naverBlog,
          caption: demoBlogPosts.first.title,
        ),
      ];
      demoFeaturedSaved.value = demoFeaturedPosts.value;
      demoStoreViewPick.value = DemoStores.cafe;
      demoCreatorProfilePick.value = DemoCreators.byName('하루 한 컵');
      demoBlogReplaceIndex.value = 0;
    }

    void expectInitial() {
      expect(demoBlogVerified.value, isFalse);
      expect(demoFeaturedPosts.value, same(demoInitialFeaturedPosts));
      expect(demoFeaturedSaved.value, same(demoInitialFeaturedPosts));
      expect(demoStoreViewPick.value, same(DemoStores.ramen));
      expect(demoCreatorProfilePick.value, same(DemoCreators.minCloset));
      expect(demoBlogReplaceIndex.value, isNull);
    }

    testWidgets('picking a role resets the discovery and profile state', (
      tester,
    ) async {
      await open(tester, null, DemoPaths.role);
      dirtyAll();
      await tapText(tester, '콘텐츠를 만들고 싶어요');
      await tapText(tester, '내 협업 원칙 정하기');
      expect(demoRole.value, DemoRole.creator);
      expectInitial();
    });

    testWidgets('logging out resets the discovery and profile state', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.settings);
      dirtyAll();
      await tester.ensureVisible(find.text('로그아웃'));
      await settle(tester);
      await tapText(tester, '로그아웃');
      expect(path(), DemoPaths.login);
      expect(demoRole.value, isNull);
      expectInitial();
    });
  });

  group('store creator profile', () {
    /// 성과 숫자가 없다(설계 Ruling 8: 받은 좋아요·완료 협업·조회수·최고 성과).
    void expectNoStats() {
      expect(find.text('받은 좋아요'), findsNothing);
      expect(find.text('완료 협업'), findsNothing);
      expect(find.textContaining('조회'), findsNothing);
      expect(find.textContaining('최고'), findsNothing);
    }

    /// 민의 옷장 기록(B5와 같은 사람)의 프로필.
    Future<void> expectStoreProfile(WidgetTester tester) async {
      expect(path(), DemoPaths.creatorProfile);
      expect(find.text(CreatorPublicProfileText.title), findsOneWidget);
      expect(find.text('민의 옷장 기록'), findsOneWidget);
      expect(find.text('@min.closet'), findsOneWidget);
      expect(find.text('코디·액세서리 · 팔로워 2,100'), findsOneWidget);
      expect(find.text('활동 지역 · 서울특별시'), findsOneWidget);
      expect(find.text(CreatorPublicProfileText.bioTitle), findsOneWidget);
      expect(find.text(CreatorPublicProfileText.postsTitle), findsOneWidget);
      expectNoStats();
      expect(demoRedirectFallbacks, isEmpty);
    }

    /// 사장님 화면에서 연 다른 크리에이터의 프로필. 빈 칸 없이 시연 자료([DemoCreators.others])가 모두 보인다.
    Future<void> expectFullProfile(
      WidgetTester tester,
      String name,
      String info,
    ) async {
      final creator = DemoCreators.byName(name);
      expect(creator.name, name);
      expect(path(), DemoPaths.creatorProfile);
      expect(find.text(name), findsOneWidget);
      expect(find.text('@${creator.handle}'), findsOneWidget);
      expect(find.text(info), findsOneWidget);
      expect(find.text('민의 옷장 기록'), findsNothing);
      for (final tag in creator.tags) {
        expect(find.text('#$tag'), findsOneWidget);
      }
      expect(find.text(creator.bio!), findsOneWidget);
      expect(find.text(CreatorPublicProfileText.bioEmpty), findsNothing);
      await tester.scrollUntilVisible(
        find.text(creator.posts.first.caption),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text(CreatorPublicProfileText.postsTitle), findsOneWidget);
      expect(find.text(creator.posts.first.caption), findsOneWidget);
      expectNoStats();
      expect(demoRedirectFallbacks, isEmpty);
    }

    testWidgets('A9 profile button opens the tapped creator without stats', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.storeHome);
      // 첫 `프로필`은 성수 한 끼 줄의 것이다.
      await tester.tap(find.text('프로필').first);
      await settle(tester);
      expect(find.text('활동 지역 · 서울특별시 성동구'), findsOneWidget);
      await expectFullProfile(tester, '성수 한 끼', '맛집 릴스 · 팔로워 4,800');
    });

    testWidgets('A9 second profile button opens the nationwide creator', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.storeHome);
      // 둘째 `프로필`은 면치기 일기 줄의 것이다.
      await tester.tap(find.text('프로필').at(1));
      await settle(tester);
      expect(find.text('활동 지역 · 전국'), findsOneWidget);
      await expectFullProfile(tester, '면치기 일기', '라멘 리뷰 · 팔로워 12,000');
      await tester.scrollUntilVisible(
        find.text(CreatorPublicProfileText.blogNote),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text(CreatorPublicProfileText.blogButton), findsOneWidget);
    });

    test('every store-reachable creator has a complete short demo profile', () {
      for (final c in [DemoCreators.minCloset, ...DemoCreators.others]) {
        expect(c.handle, isNotEmpty, reason: c.name);
        expect(c.focus, isNotEmpty, reason: c.name);
        expect(c.followers, isNotNull, reason: c.name);
        expect(c.nationwide || (c.sido ?? '').isNotEmpty, isTrue);
        expect(c.tags.length, inInclusiveRange(1, 3), reason: c.name);
        expect(c.bio!.length, lessThanOrEqualTo(100), reason: c.name);
        // 소개에 연락처·주소를 넣지 않는다.
        expect(c.bio, isNot(matches(RegExp(r'https?:|www\.|@|\d{3}-'))));
        expect(c.posts.length, inInclusiveRange(2, 3), reason: c.name);
      }
      expect(DemoCreators.others.where((c) => c.nationwide), isNotEmpty);
    });

    testWidgets('the B5 creator profile shows posts and the blog button', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.creatorProfile);
      await expectStoreProfile(tester);
      await tester.scrollUntilVisible(
        find.text(CreatorPublicProfileText.blogNote),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text(CreatorPublicProfileText.blogButton), findsOneWidget);
      // 대표 게시물은 크리에이터 쪽 처음 두 개와 블로그에서 가져온 한 장이다.
      expect(find.text('출근 전 30초, 오늘의 손목 루틴'), findsOneWidget);
      expect(find.text('한 벌로 일주일 출근룩'), findsOneWidget);
      expectNoStats();
    });

    testWidgets('propose on the profile opens A5', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.creatorProfile);
      await tapText(tester, CreatorPublicProfileText.propose);
      expect(path(), DemoPaths.offer);
    });

    Finder reelsProfileIcon() => find.byWidgetPredicate(
      (w) =>
          w is DemoSvg &&
          w.svg.contains('width="28"') &&
          w.svg.contains('cy="8" r="4"'),
    );

    testWidgets('store B1 profile button opens the reel creator profile', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.reels);
      await tester.tap(reelsProfileIcon().last);
      await settle(tester);
      await expectStoreProfile(tester);
    });

    testWidgets('G2 applicant name opens that applicant profile', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.applicants);
      await tester.tap(find.textContaining('하루 한 컵 · '));
      await settle(tester);
      await expectFullProfile(tester, '하루 한 컵', '리빙 릴스 · 팔로워 640');
    });

    testWidgets('G2 third applicant name opens that applicant profile', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.applicants);
      // 넘기기 두 번이면 셋째 카드(서윤의 작은 취향)다.
      await tapText(tester, '넘기기');
      await tapText(tester, '넘기기');
      await tester.tap(find.textContaining('서윤의 작은 취향 · '));
      await settle(tester);
      await expectFullProfile(tester, '서윤의 작은 취향', '소품 · 데일리룩 · 팔로워 8,200');
    });

    testWidgets('G2 applicant photo opens that applicant profile', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.applicants);
      await tester.tap(
        find.byWidgetPredicate(
          (w) =>
              w is Semantics &&
              w.properties.label ==
                  CreatorPublicProfileText.photoLabel('하루 한 컵'),
        ),
      );
      await settle(tester);
      await expectFullProfile(tester, '하루 한 컵', '리빙 릴스 · 팔로워 640');

      // 누른 사람은 한 번만 쓴다: 다시 열면 B5와 같은 사람이다.
      demoRouter.go(DemoPaths.creatorProfile);
      await settle(tester);
      expect(find.text('민의 옷장 기록'), findsOneWidget);
    });

    testWidgets('brand B1 profile button still opens canvas B5', (
      tester,
    ) async {
      await open(tester, DemoRole.brand, DemoPaths.reels);
      await tester.tap(reelsProfileIcon().last);
      await settle(tester);
      expect(path(), DemoPaths.creatorView);
      expect(find.text('받은 좋아요'), findsOneWidget);
      expect(find.text('완료 협업'), findsOneWidget);
    });

    test('store cannot open B5 and brand cannot open the store profile', () {
      expect(
        demoAllowedPaths(DemoRole.store),
        isNot(contains(DemoPaths.creatorView)),
      );
      expect(
        demoAllowedPaths(DemoRole.brand),
        isNot(contains(DemoPaths.creatorProfile)),
      );
      expect(
        demoAllowedPaths(DemoRole.creator),
        containsAll([
          DemoPaths.featuredPosts,
          DemoPaths.blogVerify,
          DemoPaths.blogPick,
        ]),
      );
    });
  });

  group('new screens render in both themes', () {
    for (final mode in [ThemeMode.light, ThemeMode.dark]) {
      for (final (role, screen) in [
        (DemoRole.creator, DemoPaths.featuredPosts),
        (DemoRole.creator, DemoPaths.blogVerify),
        (DemoRole.creator, DemoPaths.blogPick),
        (DemoRole.store, DemoPaths.creatorProfile),
        (DemoRole.creator, DemoPaths.editProfile),
      ]) {
        testWidgets('${mode.name} $screen renders without errors', (
          tester,
        ) async {
          await open(tester, role, screen, mode: mode);
          expect(path(), screen);
          expect(tester.takeException(), isNull);
        });
      }
    }
  });
}

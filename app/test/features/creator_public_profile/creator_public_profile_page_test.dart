import 'package:cora/core/browser/in_app_browser.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/creator_public_profile/domain/creator_public_profile.dart';
import 'package:cora/features/creator_public_profile/domain/creator_public_profile_repository.dart';
import 'package:cora/features/creator_public_profile/presentation/pages/creator_public_profile_page.dart';
import 'package:cora/features/offers/presentation/pages/send_offer_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_in_app_browser.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_creator_public_profile_repository.dart';

/// `/store/creators/:id`를 둘러보기 위에 밀어 올려 연다. 오퍼 작성은 위치와 `extra`만 기록하는 빈 화면이다.
Future<({List<Object?> extras, List<String> opened, GoRouter router})> _pump(
  WidgetTester tester, {
  required FakeCreatorPublicProfileRepository repo,
  FakeInAppBrowser? browser,
  ThemeData? theme,
  bool largeText = false,
  String creatorId = 'c1',
}) async {
  if (largeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final opened = <String>[];
  final extras = <Object?>[];
  final router = GoRouter(
    initialLocation: AppRoutes.storeDiscover,
    routes: [
      GoRoute(
        path: AppRoutes.storeDiscover,
        builder: (context, state) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () => context.push(AppRoutes.storeCreator(creatorId)),
              child: const Text('go profile'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: AppRoutes.storeCreatorPattern,
        builder: (context, state) =>
            CreatorPublicProfilePage(creatorId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/store/offers/new/:creatorId',
        builder: (context, state) {
          opened.add(state.uri.toString());
          extras.add(state.extra);
          return Scaffold(body: Text('opened ${state.uri}'));
        },
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        creatorPublicProfileRepositoryProvider.overrideWithValue(repo),
        inAppBrowserProvider.overrideWithValue(browser ?? FakeInAppBrowser()),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('go profile'));
  await tester.pumpAndSettle();
  return (extras: extras, opened: opened, router: router);
}

FakeCreatorPublicProfileRepository _repoOf(CreatorPublicProfile profile) =>
    FakeCreatorPublicProfileRepository([profile]);

void main() {
  setUpAll(loadAppFonts);

  for (final (label, theme) in [
    ('light', coraLightTheme),
    ('dark', coraDarkTheme),
  ]) {
    testWidgets('shows name handle region tags bio and three posts ($label)', (
      tester,
    ) async {
      await _pump(tester, repo: _repoOf(publicProfile()), theme: theme);

      expect(find.text('크리에이터 프로필'), findsOneWidget);
      expect(find.text('서윤의 작은 취향'), findsOneWidget);
      expect(find.text('@seoyun_table'), findsOneWidget);
      expect(find.text('일상형 릴스 · 팔로워 3,100'), findsOneWidget);
      expect(find.text('활동 지역 · 서울특별시 성동구'), findsOneWidget);
      expect(find.text('#주말 방문'), findsOneWidget);
      expect(find.text('#촬영 3일'), findsOneWidget);
      expect(find.text('소개'), findsOneWidget);
      expect(find.text('성수동에서 카페와 식당을 찍어요.'), findsOneWidget);
      expect(find.text('대표 게시물'), findsOneWidget);
      expect(find.text('성수동 카페 릴스'), findsOneWidget);
      expect(find.text('을지로 노포 탐방'), findsOneWidget);
      expect(find.text('한강 피크닉'), findsOneWidget);
      expect(find.text('제안하기'), findsOneWidget);
    });
  }

  testWidgets('shows 전국 for a nationwide creator', (tester) async {
    await _pump(tester, repo: _repoOf(publicProfile(nationwide: true)));

    expect(find.text('활동 지역 · 전국'), findsOneWidget);
    expect(find.textContaining('서울특별시'), findsNothing);
  });

  testWidgets('shows the region without a district when none is given', (
    tester,
  ) async {
    await _pump(tester, repo: _repoOf(publicProfile(regionSigungu: null)));

    expect(find.text('활동 지역 · 서울특별시'), findsOneWidget);
  });

  testWidgets('shows the empty bio text', (tester) async {
    await _pump(tester, repo: _repoOf(publicProfile(bio: null)));

    expect(find.text('소개'), findsOneWidget);
    expect(find.text('아직 소개가 없어요.'), findsOneWidget);
  });

  testWidgets('hides the posts section when there are none', (tester) async {
    await _pump(tester, repo: _repoOf(publicProfile(posts: const [])));

    expect(find.text('대표 게시물'), findsNothing);
    expect(find.text('제안하기'), findsOneWidget);
  });

  testWidgets('hides handle tags and blog when the creator has none', (
    tester,
  ) async {
    await _pump(
      tester,
      repo: _repoOf(
        publicProfile(
          instagramHandle: null,
          tags: const [],
          blogUrl: null,
          followers: null,
          contentFocus: null,
          posts: const [],
        ),
      ),
    );

    expect(find.textContaining('@'), findsNothing);
    expect(find.text('블로그 보기'), findsNothing);
    expect(find.textContaining('블로그 주소'), findsNothing);
    expect(find.textContaining('팔로워'), findsNothing);
  });

  testWidgets('opens the blog in the in-app browser', (tester) async {
    final browser = FakeInAppBrowser();
    await _pump(tester, repo: _repoOf(publicProfile()), browser: browser);

    await tester.scrollUntilVisible(find.text('블로그 보기'), 300);
    expect(find.text('크리에이터가 직접 적은 블로그 주소예요.'), findsOneWidget);
    await tester.tap(find.text('블로그 보기'));
    await tester.pumpAndSettle();

    expect(browser.opened.map((u) => u.toString()), [
      'https://m.blog.naver.com/seoyun',
    ]);
    expect(find.text('블로그를 열지 못했어요.'), findsNothing);
  });

  testWidgets('toasts every time the blog cannot open', (tester) async {
    final browser = FakeInAppBrowser(result: false);
    await _pump(tester, repo: _repoOf(publicProfile()), browser: browser);

    await tester.scrollUntilVisible(find.text('블로그 보기'), 300);
    await tester.tap(find.text('블로그 보기'));
    await tester.pumpAndSettle();

    expect(browser.opened, hasLength(1));
    // 토스트로만 뜨고 블로그 단추 아래 본문에는 남지 않는다.
    expect(find.text('블로그를 열지 못했어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(CreatorPublicProfilePage),
        matching: find.text('블로그를 열지 못했어요.'),
      ),
      findsNothing,
    );

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('블로그를 열지 못했어요.'), findsNothing);
    await tester.tap(find.text('블로그 보기'));
    await tester.pumpAndSettle();
    expect(browser.opened, hasLength(2));
    expect(find.text('블로그를 열지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('does not offer a blog button for an address that is not an '
      'allowed blog', (tester) async {
    final browser = FakeInAppBrowser();
    await _pump(
      tester,
      repo: _repoOf(publicProfile(blogUrl: 'https://evil.example.com/naver')),
      browser: browser,
    );

    expect(find.text('블로그 보기'), findsNothing);
    expect(browser.opened, isEmpty);
  });

  testWidgets('opens the offer screen with the creator filled in', (
    tester,
  ) async {
    final shown = await _pump(
      tester,
      repo: _repoOf(publicProfile(photoUrl: 'https://x/me.jpg')),
    );

    await tester.tap(find.text('제안하기'));
    await tester.pumpAndSettle();

    expect(shown.opened, ['/store/offers/new/c1']);
    final args = shown.extras.single! as SendOfferArgs;
    expect(args.creator?.userId, 'c1');
    expect(args.creator?.displayName, '서윤의 작은 취향');
    expect(args.creator?.contentFocus, '일상형 릴스');
    expect(args.creator?.photoUrl, 'https://x/me.jpg');
  });

  testWidgets('has no performance numbers on screen', (tester) async {
    await _pump(tester, repo: _repoOf(publicProfile()));
    // 아래 칸(게시물, 블로그)까지 모두 그려진 뒤에도 성과 글자가 없어야 한다.
    await tester.scrollUntilVisible(find.text('블로그 보기'), 300);

    for (final word in ['완료 협업', '협업 ', '조회', '정산', '좋아요', '최고 성과', '받은']) {
      expect(find.textContaining(word), findsNothing, reason: word);
    }
    // 팔로워 수는 사장님 카드에도 이미 보이는 공개 정보다.
    expect(find.textContaining('팔로워 3,100'), findsOneWidget);
  });

  testWidgets('lays out without overflow at text scale 1.3 with a 100 '
      'character bio', (tester) async {
    final bio = '가' * 100;
    await _pump(
      tester,
      repo: _repoOf(
        publicProfile(
          name: '아주아주 긴 활동 이름을 가진 크리에이터의 작은 취향 채널',
          bio: bio,
          tags: const ['주말 방문', '촬영 3일', '재방문 가능', '사전 협의'],
        ),
      ),
      largeText: true,
    );

    expect(find.text(bio), findsOneWidget);
    await tester.scrollUntilVisible(find.text('블로그 보기'), 300);
    expect(tester.takeException(), isNull);
    expect(find.text('제안하기'), findsOneWidget);
  });

  testWidgets('labels each post for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, repo: _repoOf(publicProfile()));

    expect(find.bySemanticsLabel('1번 게시물, 성수동 카페 릴스'), findsOneWidget);
    expect(find.bySemanticsLabel('2번 게시물, 을지로 노포 탐방'), findsOneWidget);
    expect(find.bySemanticsLabel('3번 게시물, 한강 피크닉'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('labels the photo with the creator name and hints that the blog '
      'opens inside the app', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, repo: _repoOf(publicProfile()));

    expect(find.bySemanticsLabel('서윤의 작은 취향 프로필 사진'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('블로그 보기'), 300);
    final blog = tester.getSemantics(find.bySemanticsLabel('블로그 보기'));
    expect(blog.hint, '새 창이 앱 안에서 열림');
    expect(blog.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    handle.dispose();
  });

  testWidgets('shows the not found message for a 404 without a retry button', (
    tester,
  ) async {
    await _pump(
      tester,
      repo: FakeCreatorPublicProfileRepository([
        const CreatorPublicProfileNotFound(),
      ]),
    );

    expect(find.text('볼 수 없는 크리에이터예요.'), findsOneWidget);
    expect(find.text('다시 시도'), findsNothing);
    expect(find.text('제안하기'), findsNothing);
  });

  testWidgets('shows a retry button after a failure and loads on retry', (
    tester,
  ) async {
    final repo = FakeCreatorPublicProfileRepository([
      const CreatorPublicProfileFailure(),
      publicProfile(),
    ]);
    await _pump(tester, repo: repo);

    expect(find.text('크리에이터 프로필을 불러오지 못했어요'), findsOneWidget);
    expect(find.text('제안하기'), findsNothing);

    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(find.text('서윤의 작은 취향'), findsOneWidget);
    expect(find.text('제안하기'), findsOneWidget);
    expect(repo.requested, ['c1', 'c1']);
  });
}

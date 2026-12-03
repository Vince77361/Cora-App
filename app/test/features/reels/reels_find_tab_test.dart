import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/offers/presentation/pages/send_offer_page.dart';
import 'package:cora/features/reels/domain/reel_player.dart';
import 'package:cora/features/reels/domain/reels_repository.dart';
import 'package:cora/features/reports/domain/featured_post_report_repository.dart';
import 'package:cora/features/store_discover/domain/store_discover_repository.dart';
import 'package:cora/features/store_discover/presentation/pages/store_discover_page.dart';
import 'package:cora/features/store_discover/presentation/viewmodels/store_discover_view_model.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../reports/fake_featured_post_report_repository.dart';
import '../store_discover/fake_store_discover_repository.dart';
import 'fake_reel_player.dart';
import 'reel_fixtures.dart';

class _Harness {
  _Harness({required this.reels, required this.factory, required this.reports});

  final FakeReelsRepository reels;
  final FakeReelPlayerFactory factory;
  final FakeFeaturedPostReportRepository reports;
  final opened = <String>[];
  final extras = <Object?>[];
}

/// 찾기 화면(`/store/discover`)을 위치를 기록하는 라우터 위에 올린다. 크리에이터 프로필과 오퍼 작성은 위치와
/// `extra`만 기록하는 빈 화면이다.
Future<_Harness> _pump(
  WidgetTester tester, {
  FakeReelsRepository? reels,
  FakeFeaturedPostReportRepository? reports,
  ThemeData? theme,
  bool largeText = false,
}) async {
  if (largeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final harness = _Harness(
    reels:
        reels ??
        FakeReelsRepository([
          ReelsPage(items: [for (var i = 1; i <= 5; i++) videoReel(i)]),
        ]),
    factory: FakeReelPlayerFactory(),
    reports: reports ?? FakeFeaturedPostReportRepository(),
  );
  final router = GoRouter(
    initialLocation: AppRoutes.storeDiscover,
    routes: [
      GoRoute(
        path: AppRoutes.storeDiscover,
        builder: (context, state) => const StoreDiscoverPage(),
      ),
      GoRoute(
        path: AppRoutes.storeCreatorPattern,
        builder: (context, state) {
          harness.opened.add(state.uri.toString());
          return Scaffold(body: Text('opened ${state.uri}'));
        },
      ),
      GoRoute(
        path: '/store/offers/new/:creatorId',
        builder: (context, state) {
          harness.opened.add(state.uri.toString());
          harness.extras.add(state.extra);
          return Scaffold(body: Text('opened ${state.uri}'));
        },
      ),
      for (final path in [
        AppRoutes.store,
        AppRoutes.chats,
        AppRoutes.storeProposals,
        AppRoutes.storeDrafts,
        AppRoutes.storeInterests,
      ])
        GoRoute(
          path: path,
          builder: (context, state) => Scaffold(body: Text('opened $path')),
        ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        storeDiscoverRepositoryProvider.overrideWithValue(
          FakeStoreDiscoverRepository(cards: [storeCard('c1')]),
        ),
        storeSavedCountProvider.overrideWithValue(0),
        reelsRepositoryProvider.overrideWithValue(harness.reels),
        reelPlayerFactoryProvider.overrideWithValue(harness.factory),
        featuredPostReportRepositoryProvider.overrideWithValue(harness.reports),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return harness;
}

Future<void> _openReels(WidgetTester tester) async {
  await tester.tap(find.text('릴스'));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);
  late SemanticsHandle semantics;
  setUp(() => semantics = SemanticsBinding.instance.ensureSemantics());
  tearDown(() => semantics.dispose());

  testWidgets('switches between cards and reels on the find tab', (
    tester,
  ) async {
    final h = await _pump(tester);
    expect(find.text('카드'), findsOneWidget);
    expect(find.text('릴스'), findsOneWidget);
    // 카드 쪽이 처음이다: 덱의 버튼이 보이고 릴스는 아직 읽지 않았다.
    expect(find.bySemanticsLabel('하트'), findsOneWidget);
    expect(h.reels.cursors, isEmpty);

    await _openReels(tester);
    expect(find.text('크리에이터 1'), findsOneWidget);
    expect(find.text('제안하기'), findsOneWidget);
    expect(find.bySemanticsLabel('하트'), findsNothing);
    expect(h.reels.cursors, [null]);

    await tester.tap(find.text('카드'));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('하트'), findsOneWidget);
    expect(find.text('크리에이터 1'), findsNothing);
  });

  testWidgets('disposes every reel player when switching back to cards', (
    tester,
  ) async {
    final h = await _pump(tester);
    await _openReels(tester);
    expect(h.factory.alive, 3);
    expect(h.factory.of('https://x/v1.mp4').playing, isTrue);

    await tester.tap(find.text('카드'));
    await tester.pumpAndSettle();

    expect(h.factory.alive, 0);
  });

  testWidgets('opens the public profile from the creator name', (tester) async {
    final h = await _pump(tester);
    await _openReels(tester);

    await tester.tap(find.text('크리에이터 1'));
    await tester.pumpAndSettle();

    expect(h.opened, ['/store/creators/c1']);
  });

  testWidgets('opens the offer page from the reel', (tester) async {
    final h = await _pump(tester);
    await _openReels(tester);

    await tester.tap(find.text('제안하기'));
    await tester.pumpAndSettle();

    expect(h.opened, ['/store/offers/new/c1']);
    final args = h.extras.single as SendOfferArgs;
    expect(args.creator?.userId, 'c1');
    expect(args.creator?.displayName, '크리에이터 1');
  });

  testWidgets('shows the empty state when no reel can be shown', (
    tester,
  ) async {
    await _pump(
      tester,
      reels: FakeReelsRepository([const ReelsPage(items: [])]),
    );
    await _openReels(tester);

    expect(find.text('아직 볼 수 있는 릴스가 없어요.'), findsOneWidget);
    expect(find.text('크리에이터가 대표 게시물을 올리면 여기에 보여요.'), findsOneWidget);
  });

  testWidgets('shows the load-failed view and retries', (tester) async {
    final reels = FakeReelsRepository([
      const ReelsFailure(),
      ReelsPage(items: [videoReel(1)]),
    ]);
    await _pump(tester, reels: reels);
    await _openReels(tester);

    expect(find.text('릴스를 불러오지 못했어요'), findsOneWidget);
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(find.text('크리에이터 1'), findsOneWidget);
  });

  testWidgets('records a view after one second on a reel', (tester) async {
    final h = await _pump(tester);
    await _openReels(tester);

    await tester.pump(const Duration(seconds: 2));

    expect(h.reels.viewed, ['p1']);
  });

  testWidgets('loads the next page near the end of the reels', (tester) async {
    final reels = FakeReelsRepository([
      ReelsPage(
        items: [for (var i = 1; i <= 5; i++) videoReel(i)],
        nextCursor: 'c1',
      ),
      ReelsPage(items: [for (var i = 6; i <= 8; i++) videoReel(i)]),
    ]);
    await _pump(tester, reels: reels);
    await _openReels(tester);

    // 5칸 가운데 지금 첫 칸이면 남은 칸이 4개다. 한 칸 넘기면 3개가 되어 더 받는다.
    expect(reels.cursors, [null]);
    await tester.drag(find.byType(PageView), const Offset(0, -500));
    await tester.pumpAndSettle();

    expect(reels.cursors, [null, 'c1']);
  });

  testWidgets('keeps swiping after the whole feed was seen', (tester) async {
    final all = [for (var i = 1; i <= 6; i++) videoReel(i)];
    // 첫 쪽이 한 바퀴의 전부다. 서버는 본 기록으로 다 봤음을 알고 커서 없는 요청에 처음부터 다시 준다.
    final reels = FakeReelsRepository([
      ReelsPage(items: all),
      ReelsPage(items: all),
    ]);
    await _pump(tester, reels: reels);
    await _openReels(tester);

    Future<void> next() async {
      // 한 칸에 1초 머물러 본 기록이 가게 한 뒤 넘긴다.
      await tester.pump(const Duration(milliseconds: 1100));
      await tester.drag(find.byType(PageView), const Offset(0, -500));
      await tester.pumpAndSettle();
    }

    for (var i = 0; i < 5; i++) {
      await next();
    }
    // 마지막 칸(6번째)에 닿았다. 그 기록이 서버에 닿은 뒤 처음부터 다시 받는다.
    expect(find.text('크리에이터 6'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 1100));
    await tester.pumpAndSettle();
    expect(reels.cursors.length, greaterThanOrEqualTo(2));
    expect(reels.viewed, ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);

    // 목록이 이어져 계속 넘겨진다: 새 세대의 p1, p2.
    await tester.drag(find.byType(PageView), const Offset(0, -500));
    await tester.pumpAndSettle();
    expect(find.text('크리에이터 1'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 1100));
    expect(reels.viewed.last, 'p1');
    expect(reels.viewed.where((id) => id == 'p1'), hasLength(2));
  });

  testWidgets('keeps cycling a feed of three reels', (tester) async {
    final reels = FakeReelsRepository([
      ReelsPage(items: [for (var i = 1; i <= 3; i++) videoReel(i)]),
    ]);
    await _pump(tester, reels: reels);
    await _openReels(tester);

    // 세 칸을 지나 처음 칸이 다시 나온다.
    for (var i = 0; i < 3; i++) {
      await tester.drag(find.byType(PageView), const Offset(0, -500));
      await tester.pumpAndSettle();
    }
    expect(find.text('크리에이터 1'), findsOneWidget);
    // 처음 받기, 열 때 남은 칸이 적어 한 번, 세 번째 칸에 닿아 한 번 더: 넘길 때마다가 아니라 남은 칸이 3개 이하일 때만 묻는다.
    expect(reels.cursors.length, lessThanOrEqualTo(4));
  });

  testWidgets('keeps cycling a feed of one reel without a request loop', (
    tester,
  ) async {
    final reels = FakeReelsRepository([
      ReelsPage(items: [videoReel(1)]),
    ]);
    await _pump(tester, reels: reels);
    await _openReels(tester);

    // 칸이 늘어 남은 칸이 4개가 되면 멈춘다(끝없이 묻지 않는다).
    expect(reels.cursors.length, lessThanOrEqualTo(6));
    final before = reels.cursors.length;
    await tester.pump(const Duration(seconds: 3));
    expect(reels.cursors.length, before);

    await tester.drag(find.byType(PageView), const Offset(0, -500));
    await tester.pumpAndSettle();
    expect(find.text('크리에이터 1'), findsOneWidget);
  });

  testWidgets('reports a post once and shows the duplicate message', (
    tester,
  ) async {
    final reports = FakeFeaturedPostReportRepository([
      null,
      const ReportAlreadyFiled(),
    ]);
    final h = await _pump(tester, reports: reports);
    await _openReels(tester);

    // 첫 번째 신고: 접수하고 그 칸이 피드에서 빠진다.
    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('신고하기'));
    await tester.pumpAndSettle();
    expect(find.text('어떤 문제가 있나요?'), findsOneWidget);
    await tester.tap(find.text('다른 사람의 콘텐츠예요'));
    await tester.pump();
    await tester.tap(find.text('신고하기').last);
    await tester.pumpAndSettle();

    expect(reports.reports.single.postId, 'p1');
    expect(reports.reports.single.reason, ReportReason.copyright);
    expect(find.text('신고를 접수했어요.'), findsOneWidget);
    expect(find.text('크리에이터 1'), findsNothing);
    expect(find.text('크리에이터 2'), findsOneWidget);

    // 두 번째 신고: 서버가 409를 주면 안내하고 그 칸도 뺀다.
    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('신고하기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('광고·스팸이에요'));
    await tester.pump();
    await tester.tap(find.text('신고하기').last);
    await tester.pumpAndSettle();

    expect(reports.reports.last.postId, 'p2');
    expect(find.text('이미 신고한 콘텐츠예요.'), findsOneWidget);
    expect(find.text('크리에이터 2'), findsNothing);
    expect(find.text('크리에이터 3'), findsOneWidget);
    expect(h.reports.reports, hasLength(2));
  });

  for (final (label, theme) in [
    ('light', coraLightTheme),
    ('dark', coraDarkTheme),
  ]) {
    testWidgets('does not overflow at 1.3x text scale ($label)', (
      tester,
    ) async {
      await _pump(
        tester,
        theme: theme,
        largeText: true,
        reels: FakeReelsRepository([
          ReelsPage(
            items: [
              videoReel(
                1,
                caption: '성수동 새로 생긴 카페의 아침 풍경을 담은 한 줄 설명이에요 아주 길게 이어져요',
              ),
              photoReel(2),
            ],
          ),
        ]),
      );
      await _openReels(tester);

      expect(tester.takeException(), isNull);
      expect(find.text('제안하기'), findsOneWidget);
    });
  }
}

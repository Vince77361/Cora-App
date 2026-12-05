import 'package:cora/core/browser/in_app_browser.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/creator_public_profile/domain/creator_public_profile.dart';
import 'package:cora/features/creator_public_profile/domain/creator_public_profile_repository.dart';
import 'package:cora/features/creator_public_profile/presentation/pages/creator_public_profile_page.dart';
import 'package:cora/features/creator_public_profile/presentation/pages/creator_reels_page.dart';
import 'package:cora/features/offers/presentation/pages/send_offer_page.dart';
import 'package:cora/features/reels/domain/reel_player.dart';
import 'package:cora/features/reports/domain/featured_post_report_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_in_app_browser.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../reels/fake_reel_player.dart';
import '../reports/fake_featured_post_report_repository.dart';
import 'fake_creator_public_profile_repository.dart';

const _video1 = ProfilePost(
  id: 'v1',
  photoUrl: 'https://x/poster1.jpg',
  caption: '성수동 카페 릴스',
  videoUrl: 'https://x/v1.mp4',
  durationSec: 30,
);
const _photo2 = ProfilePost(
  id: 'ph2',
  photoUrl: 'https://x/photo2.jpg',
  caption: '을지로 노포 탐방',
);
const _video2 = ProfilePost(
  id: 'v2',
  photoUrl: 'https://x/poster2.jpg',
  caption: '망원동 빵집 릴스',
  videoUrl: 'https://x/v2.mp4',
  durationSec: 20,
);
const _video3 = ProfilePost(
  id: 'v3',
  photoUrl: 'https://x/poster3.jpg',
  caption: '한강 피크닉',
  videoUrl: 'https://x/v3.mp4',
  durationSec: 45,
);

class _Harness {
  _Harness({required this.factory, required this.reports});

  final FakeReelPlayerFactory factory;
  final FakeFeaturedPostReportRepository reports;
  final opened = <String>[];
  final extras = <Object?>[];
}

/// 둘러보기 위에 프로필을 열고, 크게 보기와 오퍼 작성도 같은 라우터에 둔다(오퍼 작성은 기록만 하는 빈 화면).
Future<_Harness> _pump(
  WidgetTester tester, {
  List<ProfilePost> posts = const [_video1, _photo2, _video3],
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
    factory: FakeReelPlayerFactory(),
    reports: reports ?? FakeFeaturedPostReportRepository(),
  );
  final router = GoRouter(
    initialLocation: AppRoutes.storeDiscover,
    routes: [
      GoRoute(
        path: AppRoutes.storeDiscover,
        builder: (context, state) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () => context.push(AppRoutes.storeCreator('c1')),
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
        path: AppRoutes.storeCreatorReelsPattern,
        builder: (context, state) => CreatorReelsPage(
          creatorId: state.pathParameters['id']!,
          initialIndex:
              int.tryParse(
                state.uri.queryParameters[AppRoutes.reelIndexParam] ?? '',
              ) ??
              0,
        ),
      ),
      GoRoute(
        path: '/store/offers/new/:creatorId',
        builder: (context, state) {
          harness.opened.add(state.uri.toString());
          harness.extras.add(state.extra);
          return Scaffold(body: Text('opened ${state.uri}'));
        },
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        creatorPublicProfileRepositoryProvider.overrideWithValue(
          FakeCreatorPublicProfileRepository([publicProfile(posts: posts)]),
        ),
        inAppBrowserProvider.overrideWithValue(FakeInAppBrowser()),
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
  await tester.tap(find.text('go profile'));
  await tester.pumpAndSettle();
  // 영상 게시물은 레이아웃이 끝난 뒤에 보이는지 본다.
  await tester.pump();
  return harness;
}

Future<void> _openPost(WidgetTester tester, String caption) async {
  final tile = find.text(caption);
  await tester.ensureVisible(tile);
  await tester.pumpAndSettle();
  await tester.tap(tile);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);
  late SemanticsHandle semantics;
  setUp(() => semantics = SemanticsBinding.instance.ensureSemantics());
  tearDown(() => semantics.dispose());

  testWidgets('autoplays a visible video post muted and leaves the far one', (
    tester,
  ) async {
    final h = await _pump(tester);

    final first = h.factory.of('https://x/v1.mp4');
    expect(first.muted, isTrue);
    expect(first.playing, isTrue);
    // 화면 밖에 있는 영상은 재생기를 만들지도 않는다.
    expect(h.factory.created.map((p) => p.url), ['https://x/v1.mp4']);
  });

  testWidgets('pauses a video when it scrolls out and plays the next one', (
    tester,
  ) async {
    final h = await _pump(tester);
    final first = h.factory.of('https://x/v1.mp4');

    await tester.drag(
      find.byType(SingleChildScrollView),
      const Offset(0, -1500),
    );
    await tester.pumpAndSettle();

    expect(first.playing, isFalse);
    final last = h.factory.of('https://x/v3.mp4');
    expect(last.muted, isTrue);
    expect(last.playing, isTrue);

    await tester.drag(
      find.byType(SingleChildScrollView),
      const Offset(0, 1500),
    );
    await tester.pumpAndSettle();
    expect(first.playing, isTrue);
    expect(last.playing, isFalse);
  });

  testWidgets('disposes the video players when leaving the profile', (
    tester,
  ) async {
    final h = await _pump(tester);
    expect(h.factory.alive, 1);

    await tester.pumpWidget(const SizedBox.shrink());

    expect(h.factory.alive, 0);
  });

  testWidgets('shows the length on a video post and none on a photo', (
    tester,
  ) async {
    await _pump(tester);

    expect(find.text('0:30'), findsOneWidget);
    expect(find.text('0:45', skipOffstage: false), findsOneWidget);
  });

  testWidgets('gives the profile photo the same hero tag as the reel', (
    tester,
  ) async {
    await _pump(tester);

    expect(
      find.byWidgetPredicate((w) => w is Hero && w.tag == 'creator:c1'),
      findsOneWidget,
    );
  });

  testWidgets('opens the pager from a public profile post', (tester) async {
    final h = await _pump(tester);

    await _openPost(tester, '을지로 노포 탐방');

    // 두 번째 게시물부터 크게 본다.
    expect(find.text('을지로 노포 탐방'), findsOneWidget);
    expect(find.text('서윤의 작은 취향'), findsOneWidget);
    expect(find.text('사진, 팔로워 3,100명'), findsOneWidget);
    expect(find.text('제안하기'), findsOneWidget);
    expect(find.bySemanticsLabel('더보기'), findsOneWidget);
    // 이 크리에이터의 영상 칸은 소리 단추를 가진다(사진 칸에는 없다).
    expect(find.bySemanticsLabel('소리 켜기'), findsNothing);
    expect(h.opened, isEmpty);
  });

  testWidgets(
    'swipes only through this creator posts and pauses the profile video',
    (tester) async {
      final h = await _pump(tester);
      final profileVideo = h.factory.of('https://x/v1.mp4');
      expect(profileVideo.playing, isTrue);

      await _openPost(tester, '을지로 노포 탐방');
      // 프로필이 크게 보기에 덮이면 프로필의 영상은 멈춘다.
      expect(profileVideo.playing, isFalse);

      await tester.drag(find.byType(PageView), const Offset(0, -500));
      await tester.pumpAndSettle();
      expect(find.text('한강 피크닉'), findsOneWidget);
      expect(find.text('릴스 0:45, 팔로워 3,100명'), findsOneWidget);
      expect(find.bySemanticsLabel('소리 켜기'), findsOneWidget);

      // 마지막 칸에서 더 넘기지 않는다.
      await tester.drag(find.byType(PageView), const Offset(0, -500));
      await tester.pumpAndSettle();
      expect(find.text('한강 피크닉'), findsOneWidget);
    },
  );

  testWidgets('closes the pager and resumes the profile video', (tester) async {
    final h = await _pump(tester);
    final profileVideo = h.factory.of('https://x/v1.mp4');
    await _openPost(tester, '을지로 노포 탐방');

    await tester.tap(find.bySemanticsLabel('닫기'));
    await tester.pumpAndSettle();

    expect(find.text('크리에이터 프로필'), findsOneWidget);
    // 둘째 게시물을 보려고 스크롤했으니 첫 영상은 아직 화면 밖이다. 다시 올리면 재생한다.
    expect(profileVideo.playing, isFalse);
    await tester.drag(
      find.byType(SingleChildScrollView),
      const Offset(0, 1500),
    );
    await tester.pumpAndSettle();
    expect(profileVideo.playing, isTrue);
  });

  testWidgets('opens the offer page from the pager like the profile button', (
    tester,
  ) async {
    final h = await _pump(tester);
    await _openPost(tester, '을지로 노포 탐방');

    await tester.tap(find.text('제안하기'));
    await tester.pumpAndSettle();

    expect(h.opened, ['/store/offers/new/c1']);
    final args = h.extras.single as SendOfferArgs;
    expect(args.creator?.userId, 'c1');
    expect(args.creator?.displayName, '서윤의 작은 취향');
    expect(args.creator?.contentFocus, '일상형 릴스');
  });

  testWidgets('the creator name in the pager is not a button', (tester) async {
    await _pump(tester);
    await _openPost(tester, '을지로 노포 탐방');

    await tester.tap(find.text('서윤의 작은 취향'));
    await tester.pumpAndSettle();

    expect(find.text('을지로 노포 탐방'), findsOneWidget);
    expect(find.bySemanticsLabel('서윤의 작은 취향 프로필 보기'), findsNothing);
  });

  testWidgets('reports a post from the pager and drops it from the profile', (
    tester,
  ) async {
    final reports = FakeFeaturedPostReportRepository();
    await _pump(tester, reports: reports);
    await _openPost(tester, '을지로 노포 탐방');

    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('신고하기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('다른 사람의 콘텐츠예요'));
    await tester.pump();
    await tester.tap(find.text('신고하기').last);
    await tester.pumpAndSettle();

    expect(reports.reports.single.postId, 'ph2');
    expect(find.text('신고를 접수했어요.'), findsOneWidget);
    // 신고한 칸은 크게 보기에서 빠지고 다음 게시물이 보인다.
    expect(find.text('을지로 노포 탐방'), findsNothing);
    expect(find.text('한강 피크닉'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('닫기'));
    await tester.pumpAndSettle();
    // 프로필에서도 빠져 있다.
    expect(find.text('을지로 노포 탐방'), findsNothing);
    expect(find.text('성수동 카페 릴스'), findsOneWidget);
  });

  testWidgets('drops a reported video without replaying it in the next slot', (
    tester,
  ) async {
    final h = await _pump(tester, posts: const [_video1, _video2, _photo2]);
    final reported = h.factory.of('https://x/v1.mp4');
    expect(reported.playing, isTrue);

    await _openPost(tester, '성수동 카페 릴스');
    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('신고하기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('다른 사람의 콘텐츠예요'));
    await tester.pump();
    await tester.tap(find.text('신고하기').last);
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('닫기'));
    await tester.pumpAndSettle();
    // 신고하러 내려간 자리에서 다시 맨 위로 올린다.
    await tester.drag(
      find.byType(SingleChildScrollView),
      const Offset(0, 1500),
    );
    await tester.pumpAndSettle();

    // 신고한 영상은 해제되고, 바로 뒤 칸이 자기 영상으로 재생한다(앞 칸의 State를 이어받지 않는다).
    expect(reported.disposed, isTrue);
    final next = h.factory.of('https://x/v2.mp4');
    expect(next.disposed, isFalse);
    expect(next.playing, isTrue);
    expect(find.text('성수동 카페 릴스'), findsNothing);
  });

  testWidgets('closes the pager when its last post is reported away', (
    tester,
  ) async {
    await _pump(tester, posts: const [_photo2]);
    await _openPost(tester, '을지로 노포 탐방');

    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('신고하기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(find.text('신고하기').last);
    await tester.pumpAndSettle();

    expect(find.text('크리에이터 프로필'), findsOneWidget);
    expect(find.text('대표 게시물'), findsNothing);
  });

  for (final (label, theme) in [
    ('light', coraLightTheme),
    ('dark', coraDarkTheme),
  ]) {
    testWidgets(
      'does not overflow at 1.3x text scale in the profile and the pager ($label)',
      (tester) async {
        await _pump(tester, theme: theme, largeText: true);
        expect(tester.takeException(), isNull);

        await _openPost(tester, '성수동 카페 릴스');
        expect(tester.takeException(), isNull);
        expect(find.text('제안하기'), findsOneWidget);
      },
    );
  }
}

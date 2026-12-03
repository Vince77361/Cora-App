import 'dart:convert';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_swipe_tokens.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_bottom_nav.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/data/api_discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/discovery/presentation/pages/creator_discovery_page.dart';
import 'package:cora/features/discovery/presentation/widgets/discovery_header.dart';
import 'package:cora/features/discovery/presentation/widgets/discovery_swipe_card.dart';
import 'package:cora/features/discovery/presentation/widgets/discovery_toast.dart';
import 'package:cora/features/discovery/presentation/widgets/store_pair_card.dart';
import 'package:cora/features/notifications/domain/notification_repository.dart';
import 'package:cora/features/principles/domain/principles_repository.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_http_client.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../notifications/fake_notification_repository.dart';
import '../principles/fake_principles_repository.dart';
import '../store_browse/fake_store_browse_repository.dart';
import 'fake_discovery_repository.dart';

/// 위치를 기록하는 라우터. 08을 `/creator`에 올리고, 08이 여는 경로는 위치 글자만 보이는 빈 화면으로 둔다.
Future<List<String>> _pump(
  WidgetTester tester,
  DiscoveryRepository repo, {
  FakeStoreBrowseRepository? stores,
  FakePrinciplesRepository? principles,
  ThemeData? theme,
  Widget Function(BuildContext, GoRouterState)? storeDetail,
}) async {
  useCanvasPhone(tester);
  final opened = <String>[];
  Widget stub(GoRouterState state) {
    opened.add(state.uri.toString());
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  final router = GoRouter(
    initialLocation: AppRoutes.creator,
    routes: [
      GoRoute(
        path: AppRoutes.creator,
        builder: (context, state) => const CreatorDiscoveryPage(),
      ),
      if (storeDetail != null)
        GoRoute(
          path: '/creator/stores/:id',
          builder: (context, state) {
            opened.add(state.uri.toString());
            return storeDetail(context, state);
          },
        ),
      for (final path in [
        if (storeDetail == null) '/creator/stores/:id',
        AppRoutes.creatorInterests,
        AppRoutes.creatorPrinciples,
        AppRoutes.creatorOffers,
        '/creator/coming-soon/:title',
        '/notifications',
      ])
        GoRoute(path: path, builder: (context, state) => stub(state)),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        discoveryRepositoryProvider.overrideWithValue(repo),
        storeBrowseRepositoryProvider.overrideWithValue(
          stores ?? FakeStoreBrowseRepository(),
        ),
        principlesRepositoryProvider.overrideWithValue(
          principles ?? FakePrinciplesRepository(principles: defaultPrinciples),
        ),
        notificationRepositoryProvider.overrideWithValue(
          FakeNotificationRepository(),
        ),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return opened;
}

/// 가게 짝 하나와 짝 없는 가게 한 장이 있는 오늘 목록.
FakeDiscoveryRepository _stores() => FakeDiscoveryRepository(
  campaignCards: [
    discoveryStore('s1'),
    discoveryStore('s2', name: '성수 베이커리'),
    discoveryStore('s3', name: '연남 비스트로'),
  ],
);

/// 가게 상세 시험용 가짜 저장소. 오늘 목록의 가게 id마다 상세가 있다.
FakeStoreBrowseRepository _storesFor(List<String> ids) =>
    FakeStoreBrowseRepository(
      stores: [for (final id in ids) ramenStore(id: id)],
    );

/// 생성 클라이언트를 거쳐 서버 목록 [cards]를 읽는 발견 저장소. 서버는 통합 2 전까지 캠페인 카드를 섞어 준다.
ApiDiscoveryRepository _serverDeck(List<Map<String, Object?>> cards) =>
    ApiDiscoveryRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')
        ..client = (FakeHttpClient()
          ..body = jsonEncode({
            'day': '2026-11-16',
            'total': cards.length,
            'cards': cards,
          })),
    );

Finder _semanticsLabeled(String label) => find.byWidgetPredicate(
  (w) => w is Semantics && w.properties.label == label,
);

final _undoButton = _semanticsLabeled('되돌리기');

Future<void> _swipe(WidgetTester tester, String name, Offset by) async {
  await tester.drag(find.text(name), by);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('store cards show the short reward line and the two tags', (
    tester,
  ) async {
    await _pump(
      tester,
      FakeDiscoveryRepository(
        campaignCards: [discoveryStore('s1', otherSido: '부산광역시')],
      ),
    );

    expect(find.text('한그릇 라멘'), findsOneWidget);
    expect(find.text('식사권 + 조회수 수당'), findsOneWidget);
    expect(find.text('#소상공인'), findsOneWidget);
    expect(find.text('#팔로워무관'), findsOneWidget);
    // 내 지역이 아닌 가게는 시·도 표지가 붙는다.
    expect(find.text('부산광역시'), findsOneWidget);
  });

  testWidgets('the header has the logo, the creator pill and the bell', (
    tester,
  ) async {
    final opened = await _pump(tester, _stores());

    expect(find.text('cora'), findsOneWidget);
    expect(find.text('광고주'), findsOneWidget);
    expect(find.text('크리에이터'), findsOneWidget);
    // 종은 로고와 알약 사이(오른쪽 묶음의 맨 앞)에 있다.
    final bell = tester.getTopLeft(find.bySemanticsLabel('알림')).dx;
    final pill = tester.getTopLeft(find.text('광고주')).dx;
    final logo = tester.getTopLeft(find.text('cora')).dx;
    expect(logo < bell && bell < pill, isTrue);

    await tester.tap(find.bySemanticsLabel('알림'));
    await tester.pumpAndSettle();
    expect(opened, ['/notifications']);
  });

  testWidgets('shows 광고주 and 크리에이터 in the 08 role pill', (tester) async {
    await _pump(tester, _stores());

    // 광고주 통합(2026-11-26)으로 브랜드가 없어져 맡기는 쪽 칸은 `광고주`다.
    expect(find.text('광고주'), findsOneWidget);
    expect(find.text('크리에이터'), findsOneWidget);
    expect(find.text('브랜드'), findsNothing);
  });

  testWidgets('the card has the canvas accessibility label', (tester) async {
    await _pump(
      tester,
      FakeDiscoveryRepository(campaignCards: [discoveryStore('s1')]),
    );

    expect(_semanticsLabeled('한그릇 라멘 오퍼 상세 보기'), findsOneWidget);
  });

  testWidgets('the creator pill is the selected cell', (tester) async {
    await _pump(tester, _stores());

    DecoratedBox cell(String label) => tester.widget<DecoratedBox>(
      find
          .ancestor(of: find.text(label), matching: find.byType(DecoratedBox))
          .first,
    );
    expect((cell('크리에이터').decoration as BoxDecoration).color, Colors.white);
    expect((cell('광고주').decoration as BoxDecoration).color, isNull);
  });

  testWidgets('the bottom menu has the five creator items with discover on', (
    tester,
  ) async {
    await _pump(tester, _stores());

    for (final label in ['발견', '관심', '대화', '협업', '프로필']) {
      expect(
        find.descendant(
          of: find.byType(CoraBottomNav),
          matching: find.text(label),
        ),
        findsOneWidget,
      );
    }
  });

  testWidgets('the toast goes away after three seconds', (tester) async {
    await _pump(
      tester,
      FakeDiscoveryRepository(campaignCards: [discoveryStore('s1')]),
    );
    await _swipe(tester, '한그릇 라멘', const Offset(300, 0));
    expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsOneWidget);

    await tester.pump(const Duration(seconds: 3));
    await tester.pump();

    expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsNothing);
  });

  group('store cards', () {
    /// 짝이 없는 가게 한 장.
    FakeDiscoveryRepository storeFirst() =>
        FakeDiscoveryRepository(campaignCards: [discoveryStore('s1')]);

    testWidgets('swiping a store card right applies to the store', (
      tester,
    ) async {
      final repo = storeFirst();
      final stores = FakeStoreBrowseRepository();
      await _pump(tester, repo, stores: stores);

      await _swipe(tester, '한그릇 라멘', const Offset(300, 0));

      // 가게 흐름 개정의 `조건 그대로 지원`과 같은 호출이다. 발견의 결정 저장은 쓰지 않는다.
      expect(stores.applied, ['s1']);
      expect(stores.pitches, [null]);
      expect(repo.decisions, isEmpty);
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsNothing);
    });

    testWidgets('an already applied store leaves the deck on a conflict', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()..conflictOnChange = true;
      await _pump(tester, storeFirst(), stores: stores);

      await _swipe(tester, '한그릇 라멘', const Offset(300, 0));

      expect(find.text('한그릇 라멘'), findsNothing);
      // 지원했다고 말하지 않고 중립 안내 하나만 뜬다.
      expect(find.text('이미 지원한 가게예요.'), findsOneWidget);
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsNothing);
      expect(find.byType(DiscoveryToastBanner), findsOneWidget);
    });

    testWidgets('undo is off right after applying to a store', (tester) async {
      final repo = FakeDiscoveryRepository(
        campaignCards: [
          discoveryStore('s1'),
          discoveryStore('s2', name: '성수 베이커리'),
          discoveryStore('s3', name: '연남 비스트로'),
          discoveryStore('s4', name: '망원 국수집'),
          discoveryStore('s5', name: '합정 분식'),
        ],
      );
      final stores = _storesFor(['s1', 's2', 's3', 's4', 's5']);
      await _pump(
        tester,
        repo,
        stores: stores,
        storeDetail: (context, state) => Scaffold(
          body: TextButton(
            onPressed: () async {
              await stores.apply(state.pathParameters['id']!);
              if (context.mounted) context.pop();
            },
            child: const Text('지원 후 닫기'),
          ),
        ),
      );

      // 먼저 첫 짝을 넘긴다. 가게만 있는 목록에서 한 장 카드를 밀어 지원하려면 짝의 한 가게가 끝나야 해서,
      // 둘째 짝의 위 가게는 상세에서 지원하고 남은 아래 가게를 밀어 지원한다.
      await _swipe(tester, '한그릇 라멘', const Offset(-300, 0));
      await tester.tap(find.text('연남 비스트로'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('지원 후 닫기'));
      await tester.pumpAndSettle();
      await _swipe(tester, '망원 국수집', const Offset(300, 0));
      expect(stores.applied, ['s3', 's4']);

      // 지원 직후의 되돌리기는 그 전의 넘김을 되살리지 않는다.
      await tester.tap(_undoButton);
      await tester.pumpAndSettle();
      expect(repo.undoCalls, 0);
      expect(repo.decisions, hasLength(2));

      // 다른 결정을 하면 다시 켜진다.
      await _swipe(tester, '합정 분식', const Offset(-300, 0));
      await tester.tap(find.text('마지막 카드 되돌리기'));
      await tester.pumpAndSettle();
      expect(repo.undoCalls, 1);
    });

    testWidgets('a failed apply brings the card back with a notice', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()..failApply = true;
      await _pump(tester, storeFirst(), stores: stores);

      await _swipe(tester, '한그릇 라멘', const Offset(300, 0));

      // 저장은 미뤄져 덱은 실패를 모른다. 뷰모델이 카드를 돌려놓고 안내를 띄운다.
      expect(tester.takeException(), isNull);
      expect(find.text('잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);

      // 돌아온 카드는 다시 밀 수 있다(실패가 빨리 와도 덱이 그 카드를 숨기지 않는다).
      stores.failApply = false;
      await _swipe(tester, '한그릇 라멘', const Offset(300, 0));
      expect(stores.applied, ['s1']);
    });

    testWidgets('swiping a store card up snaps back and saves nothing', (
      tester,
    ) async {
      final repo = storeFirst();
      final stores = FakeStoreBrowseRepository();
      await _pump(tester, repo, stores: stores);

      await _swipe(tester, '한그릇 라멘', const Offset(0, -300));

      expect(repo.decisions, isEmpty);
      expect(stores.applied, isEmpty);
      expect(find.text('저장했어요. 나만 볼 수 있어요.'), findsNothing);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('내 원칙과 맞는 가게 1 / 1'), findsOneWidget);

      // 보류 버튼도 같다.
      await tester.tap(find.bySemanticsLabel('저장'));
      await tester.pumpAndSettle();
      expect(repo.decisions, isEmpty);
      expect(find.text('한그릇 라멘'), findsOneWidget);
    });

    testWidgets('shows the pass toast without a reason action', (tester) async {
      final repo = storeFirst();
      await _pump(tester, repo);

      await _swipe(tester, '한그릇 라멘', const Offset(-300, 0));

      expect(repo.decisions.single.target, const DiscoveryTarget.store('s1'));
      expect(repo.decisions.single.outcome, SwipeOutcome.pass);
      expect(find.text('넘겼어요. 광고주에게는 알리지 않아요.'), findsOneWidget);
      // 넘김 이유는 더 묻지 않는다(설계 3.2).
      expect(find.text('이유 남기기'), findsNothing);
    });
  });

  group('store pair card', () {
    const hint = '두 가게 중 하나를 눌러 골라 주세요.';

    /// 가게 짝 하나와 그 뒤의 짝 없는 가게 한 장. 덱은 맨 위 뒤에 다음 항목을 그려 두므로, 뒤에 짝이 아닌
    /// 한 장 카드를 두어야 화면의 짝 카드가 맨 위 하나뿐이다.
    FakeDiscoveryRepository fourStores() => FakeDiscoveryRepository(
      campaignCards: [
        discoveryStore('s1'),
        discoveryStore('s2', name: '성수 베이커리'),
        discoveryStore('s3', name: '연남 비스트로'),
      ],
    );

    testWidgets('shows two stores on one card', (tester) async {
      await _pump(tester, fourStores());

      expect(find.byType(StorePairCard), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('성수 베이커리'), findsOneWidget);
      expect(find.text('마음에 드는 가게를 눌러 보세요'), findsOneWidget);
      // 짝 카드 위에는 캠페인 표지가 없다(맨 위 카드의 표지는 `1 / 3`일 것이다).
      expect(find.text('내 원칙과 맞는 가게 1 / 3'), findsNothing);
    });

    testWidgets('springs back a right swipe on a pair and shows the hint', (
      tester,
    ) async {
      final repo = fourStores();
      final stores = FakeStoreBrowseRepository();
      await _pump(tester, repo, stores: stores);

      await _swipe(tester, '한그릇 라멘', const Offset(300, 0));

      // 어느 가게인지 알 수 없으니 지원도 결정도 보내지 않는다.
      expect(stores.applied, isEmpty);
      expect(repo.decisions, isEmpty);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('성수 베이커리'), findsOneWidget);
      expect(find.text(hint), findsOneWidget);

      // 위로 밀어도 같다.
      await tester.pump(const Duration(seconds: 3));
      await tester.pump();
      expect(find.text(hint), findsNothing);
      await _swipe(tester, '성수 베이커리', const Offset(0, -300));
      expect(repo.decisions, isEmpty);
      expect(find.text(hint), findsOneWidget);
    });

    testWidgets('springs back the heart and save buttons on a pair', (
      tester,
    ) async {
      final repo = fourStores();
      final stores = FakeStoreBrowseRepository();
      await _pump(tester, repo, stores: stores);

      await tester.tap(find.bySemanticsLabel('하트'));
      await tester.pumpAndSettle();
      expect(find.text(hint), findsOneWidget);

      await tester.pump(const Duration(seconds: 3));
      await tester.pump();
      await tester.tap(find.bySemanticsLabel('저장'));
      await tester.pumpAndSettle();
      expect(find.text(hint), findsOneWidget);

      expect(repo.decisions, isEmpty);
      expect(stores.applied, isEmpty);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('성수 베이커리'), findsOneWidget);
    });

    testWidgets('passes both with the pass button', (tester) async {
      final repo = fourStores();
      await _pump(tester, repo);

      await tester.tap(find.bySemanticsLabel('넘기기'));
      await tester.pumpAndSettle();

      expect(repo.decisions.map((d) => d.target), [
        const DiscoveryTarget.store('s1'),
        const DiscoveryTarget.store('s2'),
      ]);
      expect(
        repo.decisions.map((d) => d.outcome),
        everyElement(SwipeOutcome.pass),
      );
      expect(find.text('넘겼어요. 광고주에게는 알리지 않아요.'), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsNothing);
      // 다음은 짝이 없는 셋째 가게다.
      expect(find.text('연남 비스트로'), findsOneWidget);
    });

    testWidgets('passes both with a left swipe and undo brings the pair back', (
      tester,
    ) async {
      final repo = fourStores();
      await _pump(tester, repo);

      await _swipe(tester, '한그릇 라멘', const Offset(-300, 0));
      expect(repo.decisions, hasLength(2));

      await tester.tap(_undoButton);
      await tester.pumpAndSettle();

      expect(repo.undoCalls, 2);
      expect(repo.decisions, isEmpty);
      expect(find.byType(StorePairCard), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('성수 베이커리'), findsOneWidget);
    });

    testWidgets('moves on to the next card while the pair pass is still '
        'pending', (tester) async {
      final repo = fourStores()..holdDecides = true;
      await _pump(tester, repo);

      await _swipe(tester, '한그릇 라멘', const Offset(-300, 0));
      expect(repo.decisions, isEmpty);
      expect(find.byType(StorePairCard), findsNothing);
      expect(find.text('연남 비스트로'), findsOneWidget);

      // 앞의 저장을 기다리지 않고 다음 카드도 넘긴다.
      await tester.tap(find.bySemanticsLabel('넘기기'));
      await tester.pumpAndSettle();
      expect(find.text('연남 비스트로'), findsNothing);

      for (var index = 0; index < 3; index++) {
        repo.heldDecides[index].complete();
        await tester.pumpAndSettle();
      }
      expect(repo.decisions.map((d) => d.target), [
        const DiscoveryTarget.store('s1'),
        const DiscoveryTarget.store('s2'),
        const DiscoveryTarget.store('s3'),
      ]);
    });

    testWidgets('puts the pair back and leaves one card when the second pass '
        'fails', (tester) async {
      final repo = fourStores()
        ..failDecideOn.add(const DiscoveryTarget.store('s2'));
      await _pump(tester, repo);

      await _swipe(tester, '한그릇 라멘', const Offset(-300, 0));

      expect(tester.takeException(), isNull);
      expect(repo.decisions.map((d) => d.target), [
        const DiscoveryTarget.store('s1'),
      ]);
      expect(find.text('잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
      // 첫째는 끝나서 보이지 않고 둘째가 한 장 카드로 남는다.
      expect(find.byType(StorePairCard), findsNothing);
      expect(find.text('한그릇 라멘'), findsNothing);
      expect(find.text('성수 베이커리'), findsOneWidget);
    });

    /// 가게 상세를 흉내 내는 화면. `지원`은 서버 상태를 바꾸고 닫는다, `닫기`는 아무것도 안 한다.
    Widget Function(BuildContext, GoRouterState) detailStub(
      FakeStoreBrowseRepository stores,
    ) => (context, state) {
      final id = state.pathParameters['id']!;
      return Scaffold(
        body: Column(
          children: [
            TextButton(
              onPressed: () async {
                await stores.apply(id);
                if (context.mounted) context.pop();
              },
              child: const Text('지원 후 닫기'),
            ),
            TextButton(
              onPressed: () => context.pop(),
              child: const Text('그냥 닫기'),
            ),
          ],
        ),
      );
    };

    testWidgets('turns a pair into a single card after applying from the '
        'store detail', (tester) async {
      final repo = fourStores();
      final stores = _storesFor(['s1', 's2', 's3', 's4']);
      await _pump(
        tester,
        repo,
        stores: stores,
        storeDetail: detailStub(stores),
      );

      await tester.tap(find.text('한그릇 라멘'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('지원 후 닫기'));
      await tester.pumpAndSettle();

      // 지원한 가게는 사라지고 남은 가게가 한 장 카드로 보인다.
      expect(find.byType(StorePairCard), findsNothing);
      expect(find.text('한그릇 라멘'), findsNothing);
      expect(find.text('성수 베이커리'), findsOneWidget);
      expect(find.text('마음에 드는 가게를 눌러 보세요'), findsNothing);
      // 지원 직후에는 되돌리기가 꺼져 있다.
      await tester.tap(_undoButton);
      await tester.pumpAndSettle();
      expect(repo.undoCalls, 0);

      // 한 장 카드를 넘기면 그 가게만 넘긴다. 방금 지원한 가게에 넘김이 가지 않는다.
      await tester.tap(find.bySemanticsLabel('넘기기'));
      await tester.pumpAndSettle();
      expect(repo.decisions.map((d) => d.target), [
        const DiscoveryTarget.store('s2'),
      ]);
    });

    testWidgets('keeps the pair when the store detail is closed without a '
        'decision', (tester) async {
      final repo = fourStores();
      final stores = _storesFor(['s1', 's2', 's3', 's4']);
      await _pump(
        tester,
        repo,
        stores: stores,
        storeDetail: detailStub(stores),
      );

      await tester.tap(find.text('한그릇 라멘'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('그냥 닫기'));
      await tester.pumpAndSettle();

      expect(find.byType(StorePairCard), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('성수 베이커리'), findsOneWidget);
    });

    testWidgets('a single store card applied from the store detail leaves the '
        'deck', (tester) async {
      final repo = FakeDiscoveryRepository(
        campaignCards: [discoveryStore('s1')],
      );
      final stores = _storesFor(['s1']);
      await _pump(
        tester,
        repo,
        stores: stores,
        storeDetail: detailStub(stores),
      );

      await tester.tap(find.text('한그릇 라멘'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('지원 후 닫기'));
      await tester.pumpAndSettle();

      expect(find.text('한그릇 라멘'), findsNothing);
    });

    testWidgets('opens the tapped store detail', (tester) async {
      final opened = await _pump(tester, fourStores());

      await tester.tap(find.text('성수 베이커리'));
      await tester.pumpAndSettle();

      expect(opened, ['/creator/stores/s2']);
    });

    testWidgets('does nothing when the gap between the halves is tapped', (
      tester,
    ) async {
      final opened = await _pump(tester, fourStores());

      final top = tester.getBottomLeft(
        find.byKey(const ValueKey('store-pair-half-s1')),
      );
      await tester.tapAt(top + const Offset(100, 4));
      await tester.pumpAndSettle();

      expect(opened, isEmpty);
    });

    testWidgets('still applies with a right swipe on a single store card', (
      tester,
    ) async {
      final repo = FakeDiscoveryRepository(
        campaignCards: [
          discoveryStore('s1'),
          discoveryStore('s2', name: '성수 베이커리'),
          discoveryStore('s3', name: '연남 비스트로'),
        ],
      );
      final stores = FakeStoreBrowseRepository();
      await _pump(tester, repo, stores: stores);

      // 짝을 넘기면 홀로 남은 셋째 가게가 한 장 카드로 나온다.
      await tester.tap(find.bySemanticsLabel('넘기기'));
      await tester.pumpAndSettle();
      expect(find.byType(StorePairCard), findsNothing);
      expect(find.text('연남 비스트로'), findsOneWidget);

      await _swipe(tester, '연남 비스트로', const Offset(300, 0));

      expect(stores.applied, ['s3']);
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsOneWidget);
    });

    testWidgets('exposes the halves as buttons and the pass button works for '
        'a screen reader', (tester) async {
      final handle = tester.ensureSemantics();
      await _pump(tester, fourStores());

      expect(find.bySemanticsLabel('가게 두 곳'), findsOneWidget);
      expect(
        tester
            .getSemantics(find.bySemanticsLabel(RegExp(r'^한그릇 라멘,')))
            .flagsCollection
            .isButton,
        isTrue,
      );
      expect(find.bySemanticsLabel('넘기기'), findsOneWidget);
      handle.dispose();
    });

    for (final dark in [false, true]) {
      testWidgets('lays out a pair without overflow at text scale 1.3 in '
          '${dark ? 'dark' : 'light'}', (tester) async {
        tester.view.physicalSize = const Size(1080, 1920);
        tester.view.devicePixelRatio = 3;
        tester.platformDispatcher.textScaleFactorTestValue = 1.3;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

        final router = GoRouter(
          initialLocation: AppRoutes.creator,
          routes: [
            GoRoute(
              path: AppRoutes.creator,
              builder: (context, state) => const CreatorDiscoveryPage(),
            ),
          ],
        );
        addTearDown(router.dispose);
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              discoveryRepositoryProvider.overrideWithValue(
                FakeDiscoveryRepository(
                  campaignCards: [
                    discoveryStore('s1', otherSido: '제주특별자치도'),
                    discoveryStore('s2', name: '성수 베이커리'),
                  ],
                ),
              ),
              storeBrowseRepositoryProvider.overrideWithValue(
                FakeStoreBrowseRepository(),
              ),
              principlesRepositoryProvider.overrideWithValue(
                FakePrinciplesRepository(),
              ),
              notificationRepositoryProvider.overrideWithValue(
                FakeNotificationRepository(),
              ),
            ],
            child: MaterialApp.router(
              routerConfig: router,
              theme: dark ? coraDarkTheme : coraLightTheme,
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.byType(StorePairCard), findsOneWidget);
        expect(find.text('제주특별자치도'), findsOneWidget);
      });
    }
  });

  group('principles banner', () {
    testWidgets('shows when no principles are set and opens them', (
      tester,
    ) async {
      final opened = await _pump(
        tester,
        _stores(),
        principles: FakePrinciplesRepository(),
      );

      expect(find.text('협업 원칙을 정하면 나와 맞는 가게를 추천해 드려요.'), findsOneWidget);
      // 띠가 있어도 카드는 그대로 보인다.
      expect(find.text('한그릇 라멘'), findsOneWidget);

      await tester.tap(find.text('정하기'));
      await tester.pumpAndSettle();
      expect(opened, ['/creator/principles']);
    });

    testWidgets(
      'keeps the deck and the banner when 09 is left without saving',
      (tester) async {
        await _pump(tester, _stores(), principles: FakePrinciplesRepository());
        await tester.tap(find.text('정하기'));
        await tester.pumpAndSettle();

        // 09가 `나중에`나 뒤로 가기로 값 없이 닫힌다.
        GoRouter.of(
          tester.element(find.text('opened /creator/principles')),
        ).pop();
        await tester.pumpAndSettle();

        expect(find.text('협업 원칙을 정하면 나와 맞는 가게를 추천해 드려요.'), findsOneWidget);
        expect(find.text('한그릇 라멘'), findsOneWidget);
      },
    );

    testWidgets('hides the banner after 09 saved the principles', (
      tester,
    ) async {
      final principles = FakePrinciplesRepository();
      await _pump(tester, _stores(), principles: principles);
      await tester.tap(find.text('정하기'));
      await tester.pumpAndSettle();

      // 09에서 원칙을 저장하고 돌아온다(저장하면 `true`를 돌려준다).
      principles.principles = defaultPrinciples;
      GoRouter.of(
        tester.element(find.text('opened /creator/principles')),
      ).pop(true);
      await tester.pumpAndSettle();

      expect(find.text('협업 원칙을 정하면 나와 맞는 가게를 추천해 드려요.'), findsNothing);
      expect(find.text('한그릇 라멘'), findsOneWidget);
    });

    testWidgets('is hidden once principles are set', (tester) async {
      await _pump(tester, _stores());

      expect(find.text('협업 원칙을 정하면 나와 맞는 가게를 추천해 드려요.'), findsNothing);
    });

    testWidgets('does not block the cards when the principles cannot be read', (
      tester,
    ) async {
      await _pump(
        tester,
        _stores(),
        principles: FakePrinciplesRepository(principles: defaultPrinciples)
          ..failFetch = true,
      );

      expect(find.text('협업 원칙을 정하면 나와 맞는 가게를 추천해 드려요.'), findsNothing);
      expect(find.text('한그릇 라멘'), findsOneWidget);
    });
  });

  group('all seen', () {
    testWidgets('shows the shared state with the canvas copy and undo', (
      tester,
    ) async {
      final repo = FakeDiscoveryRepository(campaignTotal: 3);
      final opened = await _pump(tester, repo);

      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('오늘 맞는 가게를 모두 봤어요.'), findsOneWidget);
      expect(find.text('협업 원칙을 다듬으면 더 잘 맞는 가게가 올라와요.'), findsOneWidget);
      expect(find.text('마지막 카드 되돌리기'), findsOneWidget);

      await tester.tap(find.text('협업 원칙 다듬기'));
      await tester.pumpAndSettle();
      expect(opened, ['/creator/principles']);
    });

    testWidgets('undo brings back the last passed card', (tester) async {
      final repo = FakeDiscoveryRepository(
        campaignCards: [discoveryStore('s1')],
      );
      await _pump(tester, repo);
      await _swipe(tester, '한그릇 라멘', const Offset(-300, 0));
      expect(find.text('오늘 맞는 가게를 모두 봤어요.'), findsOneWidget);

      await tester.tap(find.text('마지막 카드 되돌리기'));
      await tester.pumpAndSettle();

      expect(find.text('오늘 맞는 가게를 모두 봤어요.'), findsNothing);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('내 원칙과 맞는 가게 1 / 1'), findsOneWidget);
    });

    testWidgets('undo says it is too late when nothing can be undone', (
      tester,
    ) async {
      final repo = FakeDiscoveryRepository(campaignTotal: 2)
        ..nothingToUndo = true;
      await _pump(tester, repo);

      await tester.tap(find.text('마지막 카드 되돌리기'));
      await tester.pumpAndSettle();

      expect(find.text('되돌릴 수 없어요. 내일 추천에 다시 나올 수 있어요.'), findsOneWidget);
    });
  });

  testWidgets('tapping a store card opens the store detail', (tester) async {
    final opened = await _pump(
      tester,
      FakeDiscoveryRepository(campaignCards: [discoveryStore('s1')]),
    );

    await tester.tap(find.text('한그릇 라멘'));
    await tester.pumpAndSettle();

    expect(opened, ['/creator/stores/s1']);
  });

  testWidgets('creator deck shows only store pairs', (tester) async {
    await _pump(
      tester,
      _serverDeck([
        serverCampaignCard('camp-1', brand: '느린 결'),
        serverStoreCard('s1'),
        serverStoreCard('s2', name: '성수 베이커리'),
        serverCampaignCard('camp-2', brand: '결 리빙'),
        serverStoreCard('s3', name: '연남 비스트로'),
        serverStoreCard('s4', name: '망원 국수집'),
      ]),
    );

    // 캠페인 카드는 한 장도 없고 맨 위는 가게 짝이다.
    expect(find.byType(StorePairCard), findsWidgets);
    expect(find.byType(DiscoverySwipeCard), findsNothing);
    expect(find.text('느린 결'), findsNothing);
    expect(find.text('결 리빙'), findsNothing);
    expect(find.text('한그릇 라멘'), findsOneWidget);
    expect(find.text('성수 베이커리'), findsOneWidget);
  });

  testWidgets('a deck with only campaign cards shows the empty state', (
    tester,
  ) async {
    await _pump(
      tester,
      _serverDeck([
        serverCampaignCard('camp-1', brand: '느린 결'),
        serverCampaignCard('camp-2', brand: '결 리빙'),
      ]),
    );

    expect(find.text('아직 추천할 가게가 없어요.'), findsOneWidget);
    expect(find.text('느린 결'), findsNothing);
  });

  testWidgets('shows the empty state when today has no card', (tester) async {
    await _pump(tester, FakeDiscoveryRepository());

    expect(find.text('아직 추천할 가게가 없어요.'), findsOneWidget);
  });

  testWidgets('offers a retry when today cannot be loaded', (tester) async {
    final repo = _stores()..failCampaignFetch = true;
    await _pump(tester, repo);
    expect(find.text('추천을 불러오지 못했어요'), findsOneWidget);

    repo.failCampaignFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('한그릇 라멘'), findsOneWidget);
  });

  testWidgets('uses the 08 dark colors for the toast and the card area', (
    tester,
  ) async {
    await _pump(tester, _stores(), theme: coraDarkTheme);
    // 짝 카드를 오른쪽으로 밀면 카드는 제자리에 남고 안내 알림이 뜬다(덱과 알림을 함께 본다).
    await _swipe(tester, '한그릇 라멘', const Offset(300, 0));

    final toast =
        tester
                .widget<DecoratedBox>(
                  find
                      .descendant(
                        of: find.byType(DiscoveryToastBanner),
                        matching: find.byType(DecoratedBox),
                      )
                      .first,
                )
                .decoration
            as BoxDecoration;
    // 08 다크: 바탕 #0F1012, 글자 #F2F3F5, 그림자 rgba(23,24,28,0.16).
    expect(toast.color, const Color(0xFF0F1012));
    expect(toast.boxShadow!.single.color, const Color(0x2917181C));
    final text = tester.widget<Text>(find.text('두 가게 중 하나를 눌러 골라 주세요.'));
    expect(text.style!.color, const Color(0xFFF2F3F5));

    final deck = tester
        .widgetList<DecoratedBox>(
          find.descendant(
            of: find.byType(CreatorDiscoveryPage),
            matching: find.byType(DecoratedBox),
          ),
        )
        .map((b) => b.decoration)
        .whereType<BoxDecoration>()
        .where((d) => d.color == CoraSwipeTokens.creatorBackdropDark);
    expect(deck, isNotEmpty);
    // 하단 메뉴의 고른 탭은 #F2F3F5다.
    expect(CoraColors.dark.navActive, const Color(0xFFF2F3F5));
    expect(find.byType(DiscoveryRolePill), findsOneWidget);
  });

  testWidgets('does not overflow at 1.3x text scale on a small phone', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 1920);
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    final router = GoRouter(
      initialLocation: AppRoutes.creator,
      routes: [
        GoRoute(
          path: AppRoutes.creator,
          builder: (context, state) => const CreatorDiscoveryPage(),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          discoveryRepositoryProvider.overrideWithValue(
            FakeDiscoveryRepository(
              campaignCards: [discoveryStore('s1', otherSido: '부산광역시')],
            ),
          ),
          storeBrowseRepositoryProvider.overrideWithValue(
            FakeStoreBrowseRepository(),
          ),
          principlesRepositoryProvider.overrideWithValue(
            FakePrinciplesRepository(),
          ),
          notificationRepositoryProvider.overrideWithValue(
            FakeNotificationRepository(),
          ),
        ],
        child: MaterialApp.router(routerConfig: router, theme: coraLightTheme),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.text('협업 원칙을 정하면 나와 맞는 가게를 추천해 드려요.'), findsOneWidget);
  });
}

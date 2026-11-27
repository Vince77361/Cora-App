import 'dart:async';
import 'dart:convert';

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/demo/demo_app.dart';
import 'package:cora/features/demo/demo_paths.dart';
import 'package:cora/features/demo/demo_role.dart';
import 'package:cora/features/demo/demo_router.dart';
import 'package:cora/features/demo/g5/store_page_page.dart';
import 'package:cora/features/demo/shared/demo_collab_rules.dart';
import 'package:cora/features/demo/shared/demo_delivery.dart';
import 'package:cora/features/demo/shared/demo_naver_search.dart';
import 'package:cora/features/demo/shared/demo_ui.dart';
import 'package:cora/features/store_onboarding/domain/naver_place.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// 가게 사장님 첫 단계 "네이버에서 내 가게 찾기"(N1~N3) 시연 화면과 실제 검색 어댑터.
Future<void> _loadFonts() async {
  final loader = FontLoader('NotoSansKR');
  for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
    loader.addFont(rootBundle.load('assets/fonts/NotoSansKR-$w.otf'));
  }
  await loader.load();
}

/// 정해 둔 결과를 돌려주거나 정해 둔 예외를 던지는 손으로 쓴 가짜 검색.
class _ScriptedSearch implements DemoNaverSearch {
  _ScriptedSearch({this.places = const [], this.error, this.pending});

  final List<DemoNaverPlace> places;
  final Object? error;

  /// 있으면 이 완료를 기다린다(찾는 중 상태를 보려고).
  final Completer<void>? pending;
  final calls = <(String, String?)>[];

  @override
  Future<List<DemoNaverPlace>> search(String name, String? area) async {
    calls.add((name, area));
    await pending?.future;
    final e = error;
    if (e != null) throw e;
    return places;
  }
}

/// 손으로 쓴 가짜 토큰. 서버가 거절하면 [forgotten]이 켜진다.
class _FakeToken implements DemoAccessToken {
  _FakeToken([this.token = 'test-token', this.error]);

  final String token;
  final Object? error;
  var forgotten = 0;

  @override
  Future<String> get() async {
    final e = error;
    if (e != null) throw e;
    return token;
  }

  @override
  void forget() => forgotten++;
}

void main() {
  setUpAll(_loadFonts);
  setUp(() {
    demoRole.value = null;
    resetDemoDelivery();
    resetDemoReservation();
    resetDemoNaverSearch();
    resetDemoStorePagePick();
    demoRedirectFallbacks.clear();
  });
  tearDown(() {
    demoRole.value = null;
    resetDemoNaverSearch();
    resetDemoStorePagePick();
  });

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 800));
  }

  Future<void> start(WidgetTester tester, [String? at]) async {
    tester.view.physicalSize = const Size(390, 844) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const DemoApp());
    demoRouter.go(at ?? DemoPaths.naverSearch);
    await settle(tester);
  }

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await settle(tester);
  }

  List<String> stack() => [
    for (final m in demoRouter.routerDelegate.currentConfiguration.matches)
      m.matchedLocation,
  ];
  String path() => stack().last;

  final nameField = find.byKey(const ValueKey('demoNaver.name'));
  final areaField = find.byKey(const ValueKey('demoNaver.area'));

  Future<void> searchFor(
    WidgetTester tester,
    String name, [
    String? area,
  ]) async {
    await tester.enterText(nameField, name);
    if (area != null) await tester.enterText(areaField, area);
    await settle(tester);
    await tapText(tester, StoreNaverSearchPage.searchLabel);
  }

  group('flow', () {
    testWidgets('picking the store role opens the naver search screen', (
      tester,
    ) async {
      await start(tester, DemoPaths.role);
      await tapText(tester, '가게를 알리고 싶어요');
      await tapText(tester, '가게 링크로 시작하기');
      expect(path(), DemoPaths.naverSearch);
      expect(stack().length, 1);
      expect(demoRole.value, DemoRole.store);
      expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
      expect(demoRedirectFallbacks, isEmpty);
    });

    testWidgets('the input screen shows every public text of the real page', (
      tester,
    ) async {
      await start(tester);
      for (final text in [
        StoreNaverSearchPage.title,
        StoreNaverSearchPage.subtitle,
        StoreNaverSearchPage.nameLabel,
        StoreNaverSearchPage.areaLabel,
        StoreNaverSearchPage.nameHint,
        StoreNaverSearchPage.areaHint,
        StoreNaverSearchPage.note,
        StoreNaverSearchPage.searchLabel,
        StoreNaverSearchPage.linksLabel,
        StoreNaverSearchPage.manualLabel,
      ]) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
    });

    testWidgets('the search button does nothing until a name is entered', (
      tester,
    ) async {
      final search = _ScriptedSearch(places: FakeDemoNaverSearch.places);
      demoNaverSearch = search;
      await start(tester);
      await tapText(tester, StoreNaverSearchPage.searchLabel);
      expect(search.calls, isEmpty);
      expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
    });

    testWidgets('the fake search shows the demo branches as candidates', (
      tester,
    ) async {
      await start(tester);
      await searchFor(tester, '한그릇 라멘', '성수동');
      expect(find.text(StoreNaverSearchPage.foundTitle(2)), findsOneWidget);
      // 두 후보의 이름이 같아(지점만 다르다) 실제 앱처럼 지점 안내가 나온다. 안내 끝은 "내 가게를 골라 주세요."다.
      expect(find.text(StoreNaverSearchPage.sameNameGuide(2)), findsOneWidget);
      expect(
        find.bySemanticsLabel(StoreNaverSearchPage.resultsLabel),
        findsOneWidget,
      );
      expect(find.text('성수점'), findsOneWidget);
      expect(find.text('합정점'), findsOneWidget);
      expect(find.textContaining('라멘 · 서울 성동구 성수동2가'), findsOneWidget);
      expect(find.textContaining('라멘 · 서울 마포구 합정동'), findsOneWidget);
      expect(find.text(StoreNaverSearchPage.sourceNote), findsOneWidget);
      expect(find.text('한그릇 라멘 · 성수동'), findsOneWidget);
      expect(find.text(StoreNaverSearchPage.createLabel), findsOneWidget);
    });

    testWidgets('a single candidate shows the plain pick guide', (
      tester,
    ) async {
      demoNaverSearch = _ScriptedSearch(
        places: [FakeDemoNaverSearch.places.first],
      );
      await start(tester);
      await searchFor(tester, '한그릇 라멘');
      expect(find.text(StoreNaverSearchPage.foundTitle(1)), findsOneWidget);
      expect(find.text(StoreNaverSearchPage.pickGuide), findsOneWidget);
    });

    testWidgets('the name and area are sent trimmed to the search', (
      tester,
    ) async {
      final search = _ScriptedSearch(places: FakeDemoNaverSearch.places);
      demoNaverSearch = search;
      await start(tester);
      await searchFor(tester, '  한그릇 라멘 ', ' ');
      expect(search.calls, [('한그릇 라멘', null)]);
    });

    testWidgets('picking a candidate and creating opens the store page', (
      tester,
    ) async {
      await start(tester, DemoPaths.role);
      await tapText(tester, '가게를 알리고 싶어요');
      await tapText(tester, '가게 링크로 시작하기');
      await searchFor(tester, '한그릇 라멘');
      // 고르기 전에는 만들 수 없다.
      await tapText(tester, StoreNaverSearchPage.createLabel);
      expect(path(), DemoPaths.naverSearch);

      await tester.tap(
        find.byKey(const ValueKey('demoNaver.result.demo-hangeureut-seongsu')),
      );
      await settle(tester);
      await tapText(tester, StoreNaverSearchPage.createLabel);
      expect(path(), DemoPaths.storePage);
      expect(stack(), [DemoPaths.naverSearch, DemoPaths.storePage]);
      expect(demoRedirectFallbacks, isEmpty);

      // A3에서 뒤로 오면 고른 결과가 그대로 있다.
      demoRouter.pop();
      await settle(tester);
      expect(find.text(StoreNaverSearchPage.foundTitle(2)), findsOneWidget);
    });

    testWidgets('the picked branch carries its name and place into A3', (
      tester,
    ) async {
      await start(tester, DemoPaths.role);
      await tapText(tester, '가게를 알리고 싶어요');
      await tapText(tester, '가게 링크로 시작하기');
      await searchFor(tester, '한그릇 라멘');
      await tester.tap(
        find.byKey(const ValueKey('demoNaver.result.demo-hangeureut-hapjeong')),
      );
      await settle(tester);
      await tapText(tester, StoreNaverSearchPage.createLabel);
      expect(path(), DemoPaths.storePage);
      expect(find.text('한그릇 라멘 합정점'), findsOneWidget);
      expect(find.text('라멘, 합정동'), findsOneWidget);
      expect(find.text(StorePagePage.canvasName), findsNothing);
      expect(find.text(StorePagePage.canvasPlace), findsNothing);
      // 네이버가 주지 않는 칸은 캔버스 값 그대로다.
      expect(find.text('돈코츠 라멘 11,000원'), findsOneWidget);
      expect(find.text('11:30 – 21:00'), findsOneWidget);
      // 고른 가게는 A3가 한 번 읽고 비운다.
      expect(demoStorePagePick.value, isNull);

      // 뒤로 갔다가 다른 길로 A3를 다시 열면 캔버스의 한그릇 라멘이다.
      demoRouter.pop();
      await settle(tester);
      demoRouter.go(DemoPaths.storePage);
      await settle(tester);
      expect(find.text(StorePagePage.canvasName), findsOneWidget);
      expect(find.text('한그릇 라멘 합정점'), findsNothing);
    });

    testWidgets('A3 opened without a pick shows the canvas store', (
      tester,
    ) async {
      demoRole.value = DemoRole.store;
      await start(tester, DemoPaths.storePage);
      expect(path(), DemoPaths.storePage);
      expect(find.text(StorePagePage.canvasName), findsOneWidget);
      expect(find.text(StorePagePage.canvasPlace), findsOneWidget);
      expect(
        find.textContaining('cora.page/l/hangeureut-ramen'),
        findsOneWidget,
      );
    });

    test('the A3 place line skips missing parts', () {
      const full = NaverPlace(
        placeKey: 'k',
        name: '골목 카페',
        address: '서울 [주소]',
        category: '카페',
        neighborhood: '연남동',
        regionSigungu: '마포구',
      );
      const noArea = NaverPlace(
        placeKey: 'k',
        name: '골목 카페',
        address: '서울 [주소]',
        category: '카페',
        regionSigungu: '마포구',
      );
      const bare = NaverPlace(placeKey: 'k', name: '골목 카페', address: '[주소]');
      expect(StorePagePage.placeLine(full), '카페, 연남동');
      expect(StorePagePage.placeLine(noArea), '카페, 마포구');
      expect(StorePagePage.placeLine(bare), '');
    });

    testWidgets('picking a role clears the naver store pick', (tester) async {
      await start(tester, DemoPaths.role);
      demoStorePagePick.value = FakeDemoNaverSearch.places.last;
      await tapText(tester, '가게를 알리고 싶어요');
      await tapText(tester, '가게 링크로 시작하기');
      expect(demoRole.value, DemoRole.store);
      expect(demoStorePagePick.value, isNull);
    });

    testWidgets('logging out clears the naver store pick', (tester) async {
      demoRole.value = DemoRole.store;
      await start(tester, DemoPaths.settings);
      demoStorePagePick.value = FakeDemoNaverSearch.places.last;
      await tester.ensureVisible(find.text('로그아웃'));
      await settle(tester);
      await tapText(tester, '로그아웃');
      expect(path(), DemoPaths.login);
      expect(demoStorePagePick.value, isNull);
    });

    testWidgets('the retry pill and back return to the input with the text', (
      tester,
    ) async {
      await start(tester);
      await searchFor(tester, '한그릇 라멘', '성수동');
      await tapText(tester, StoreNaverSearchPage.retryLabel);
      expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('성수동'), findsOneWidget);

      await tapText(tester, StoreNaverSearchPage.searchLabel);
      expect(find.text(StoreNaverSearchPage.foundTitle(2)), findsOneWidget);
      // 머리글 뒤로도 결과에서 입력 화면으로 돌아간다(화면은 그대로).
      await tester.tap(
        find.byWidgetPredicate(
          (w) => w is DemoSvg && w.svg.contains('M15 5l-7 7 7 7'),
        ),
      );
      await settle(tester);
      expect(path(), DemoPaths.naverSearch);
      expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
    });

    testWidgets('an empty result shows the not found state', (tester) async {
      demoNaverSearch = _ScriptedSearch();
      await start(tester);
      await searchFor(tester, '없는 가게');
      expect(find.text(StoreNaverSearchPage.emptyTitle), findsOneWidget);
      expect(find.text(StoreNaverSearchPage.emptyBody), findsOneWidget);
      // N3에서도 아래 두 줄 링크와 다시 찾기 버튼이 있다.
      expect(find.text(StoreNaverSearchPage.linksLabel), findsOneWidget);
      expect(find.text(StoreNaverSearchPage.manualLabel), findsOneWidget);
      expect(find.text(StoreNaverSearchPage.retryLabel), findsNWidgets(2));
      await tester.tap(find.byKey(const ValueKey('demoNaver.primary')));
      await settle(tester);
      expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
    });

    for (final (label, error) in <(String, Object)>[
      (
        'an unreachable',
        const DemoNaverSearchException(DemoNaverSearchProblem.unreachable),
      ),
      (
        'a rate limited',
        const DemoNaverSearchException(DemoNaverSearchProblem.rateLimited),
      ),
      (
        'a rejected',
        const DemoNaverSearchException(DemoNaverSearchProblem.rejected),
      ),
      ('an unknown', StateError('raw server detail')),
    ]) {
      testWidgets('$label failure shows the real unreachable text', (
        tester,
      ) async {
        demoNaverSearch = _ScriptedSearch(error: error);
        await start(tester);
        await searchFor(tester, '한그릇 라멘');
        expect(find.text(StoreNaverSearchPage.unreachable), findsOneWidget);
        expect(find.textContaining('raw server detail'), findsNothing);
        // 입력 화면과 입력값이 그대로 남는다.
        expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
        expect(find.text('한그릇 라멘'), findsOneWidget);
      });
    }

    testWidgets('the live search with no server shows the unreachable text', (
      tester,
    ) async {
      // 실제 검색을 켰는데 로컬 서버가 꺼져 있는 경우: 연결이 거절된다.
      var requests = 0;
      demoNaverSearch = LiveDemoNaverSearch(
        apiBaseUrl: 'http://127.0.0.1:3000',
        token: _FakeToken(),
        client: MockClient((_) async {
          requests++;
          throw http.ClientException('Connection refused');
        }),
      );
      await start(tester);
      await searchFor(tester, '한그릇 라멘', '성수동');
      expect(requests, 1);
      expect(find.text(StoreNaverSearchPage.unreachable), findsOneWidget);
      expect(find.textContaining('Connection refused'), findsNothing);
      expect(find.text(StoreNaverSearchPage.title), findsOneWidget);
      // 서버가 없어도 다른 길(링크·직접 입력)로는 계속 갈 수 있다.
      await tapText(tester, StoreNaverSearchPage.manualLabel);
      expect(path(), DemoPaths.storeManual);
    });

    testWidgets('the button reads searching while the search runs', (
      tester,
    ) async {
      final pending = Completer<void>();
      demoNaverSearch = _ScriptedSearch(
        places: FakeDemoNaverSearch.places,
        pending: pending,
      );
      await start(tester);
      await searchFor(tester, '한그릇 라멘');
      expect(find.text(StoreNaverSearchPage.searchingLabel), findsOneWidget);
      pending.complete();
      await settle(tester);
      expect(find.text(StoreNaverSearchPage.foundTitle(2)), findsOneWidget);
    });

    testWidgets('the links open the store link and manual screens', (
      tester,
    ) async {
      await start(tester, DemoPaths.role);
      await tapText(tester, '가게를 알리고 싶어요');
      await tapText(tester, '가게 링크로 시작하기');
      await tapText(tester, StoreNaverSearchPage.linksLabel);
      expect(path(), DemoPaths.storeLink);
      demoRouter.pop();
      await settle(tester);
      await tapText(tester, StoreNaverSearchPage.manualLabel);
      expect(path(), DemoPaths.storeManual);
      expect(stack(), [DemoPaths.naverSearch, DemoPaths.storeManual]);
      expect(demoRedirectFallbacks, isEmpty);
    });

    testWidgets('only the store role can open the naver search screen', (
      tester,
    ) async {
      expect(demoAllowedPaths(DemoRole.store), contains(DemoPaths.naverSearch));
      expect(
        demoAllowedPaths(DemoRole.brand),
        isNot(contains(DemoPaths.naverSearch)),
      );
      expect(
        demoAllowedPaths(DemoRole.creator),
        isNot(contains(DemoPaths.naverSearch)),
      );
      expect(
        DemoPaths.forCanvas('NNaverSearch.dc.html'),
        DemoPaths.naverSearch,
      );
      expect(DemoPaths.all, contains(DemoPaths.naverSearch));
    });
  });

  group('render', () {
    for (final mode in [ThemeMode.light, ThemeMode.dark]) {
      testWidgets('the results state renders in ${mode.name} mode', (
        tester,
      ) async {
        tester.view.physicalSize = const Size(390, 844) * 3;
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(
          MaterialApp.router(
            theme: coraLightTheme,
            darkTheme: coraDarkTheme,
            themeMode: mode,
            routerConfig: demoRouter,
          ),
        );
        demoRouter.go(DemoPaths.naverSearch);
        await settle(tester);
        await searchFor(tester, '한그릇 라멘');
        await tester.tap(
          find.byKey(
            const ValueKey('demoNaver.result.demo-hangeureut-hapjeong'),
          ),
        );
        await settle(tester);
        expect(tester.takeException(), isNull);
        expect(find.text(StoreNaverSearchPage.foundTitle(2)), findsOneWidget);
      });
    }
  });

  group('live search', () {
    test('sends the bearer token and query and parses candidates', () async {
      late http.Request seen;
      final client = MockClient((request) async {
        seen = request;
        return http.Response.bytes(
          utf8.encode(
            jsonEncode([
              {
                'placeKey': 'k1',
                'name': '한그릇 라멘 성수점',
                'category': '라멘',
                'address': '서울 성동구 성수동2가 [주소]',
                'neighborhood': '성수동2가',
                'regionSido': '서울',
                'regionSigungu': '성동구',
                'branchLabel': '성수점',
              },
              {
                'placeKey': 'k2',
                'name': '한그릇',
                'category': null,
                'address': '서울 마포구 합정동 [주소]',
                'neighborhood': null,
                'regionSido': null,
                'regionSigungu': null,
                'branchLabel': null,
              },
            ]),
          ),
          200,
        );
      });
      final live = LiveDemoNaverSearch(
        apiBaseUrl: 'http://127.0.0.1:3000/',
        token: _FakeToken(),
        client: client,
      );

      final found = await live.search('한그릇 라멘', '성수동');

      expect(seen.method, 'GET');
      expect(seen.url.path, '/stores/me/naver-search');
      expect(seen.url.queryParameters, {'name': '한그릇 라멘', 'area': '성수동'});
      expect(seen.headers['Authorization'], 'Bearer test-token');
      expect(found, [
        const NaverPlace(
          placeKey: 'k1',
          name: '한그릇 라멘 성수점',
          category: '라멘',
          address: '서울 성동구 성수동2가 [주소]',
          neighborhood: '성수동2가',
          regionSido: '서울',
          regionSigungu: '성동구',
          branchLabel: '성수점',
        ),
        const NaverPlace(
          placeKey: 'k2',
          name: '한그릇',
          address: '서울 마포구 합정동 [주소]',
        ),
      ]);
      expect(found.first.baseName, '한그릇 라멘');
    });

    test('leaves out an empty area', () async {
      late Uri seen;
      final live = LiveDemoNaverSearch(
        apiBaseUrl: 'http://127.0.0.1:3000',
        token: _FakeToken(),
        client: MockClient((request) async {
          seen = request.url;
          return http.Response('[]', 200);
        }),
      );
      expect(await live.search('한그릇 라멘', null), isEmpty);
      expect(seen.queryParameters, {'name': '한그릇 라멘'});
    });

    Future<DemoNaverSearchProblem?> problemFor(
      MockClient client, {
      _FakeToken? token,
    }) async {
      final live = LiveDemoNaverSearch(
        apiBaseUrl: 'http://127.0.0.1:3000',
        token: token ?? _FakeToken(),
        client: client,
      );
      try {
        await live.search('한그릇 라멘', null);
        return null;
      } on DemoNaverSearchException catch (e) {
        return e.problem;
      }
    }

    for (final (status, problem) in [
      (401, DemoNaverSearchProblem.rejected),
      (403, DemoNaverSearchProblem.rejected),
      (429, DemoNaverSearchProblem.rateLimited),
      (500, DemoNaverSearchProblem.unreachable),
      (502, DemoNaverSearchProblem.unreachable),
      (400, DemoNaverSearchProblem.unreachable),
    ]) {
      test('maps status $status to ${problem.name}', () async {
        final token = _FakeToken();
        final got = await problemFor(
          MockClient((_) async => http.Response('{"code":"X"}', status)),
          token: token,
        );
        expect(got, problem);
        // 거절(401·403)이면 다음 찾기에서 새로 로그인한다.
        expect(
          token.forgotten,
          problem == DemoNaverSearchProblem.rejected ? 1 : 0,
        );
      });
    }

    test('maps a network failure to unreachable', () async {
      final got = await problemFor(
        MockClient((_) async => throw http.ClientException('offline')),
      );
      expect(got, DemoNaverSearchProblem.unreachable);
    });

    test('maps an unreadable body to unreachable', () async {
      final got = await problemFor(
        MockClient((_) async => http.Response('not json', 200)),
      );
      expect(got, DemoNaverSearchProblem.unreachable);
    });

    test(
      'passes a sign in failure through without calling the server',
      () async {
        var called = false;
        final got = await problemFor(
          MockClient((_) async {
            called = true;
            return http.Response('[]', 200);
          }),
          token: _FakeToken(
            '',
            const DemoNaverSearchException(DemoNaverSearchProblem.unreachable),
          ),
        );
        expect(got, DemoNaverSearchProblem.unreachable);
        expect(called, isFalse);
      },
    );

    test('the exception text never carries server details', () {
      expect(
        const DemoNaverSearchException(
          DemoNaverSearchProblem.rejected,
        ).toString(),
        'DemoNaverSearchException(rejected)',
      );
    });

    group('account', () {
      DemoAccount? pick({
        String url = 'https://dev.supabase.test',
        String key = 'anon',
        String api = 'http://127.0.0.1:3000',
        String email = '',
        String password = '',
        String flag = '',
      }) => DemoLiveConfig.accountFor(
        supabaseUrl: url,
        supabaseAnonKey: key,
        apiBaseUrl: api,
        email: email,
        password: password,
        liveFlag: flag,
      );

      test('stays fake without the live flag or the owner account', () {
        expect(pick(), isNull);
        expect(pick(flag: 'off'), isNull);
        expect(pick(email: 'owner@example.com'), isNull);
      });

      test('stays fake when a server define is missing', () {
        for (final account in [
          pick(url: '', flag: 'on'),
          pick(key: '', flag: 'on'),
          pick(api: '', flag: 'on'),
          pick(api: '', email: 'owner@example.com', password: 'pw'),
        ]) {
          expect(account, isNull);
        }
      });

      test('the owner account wins over the seed store account', () {
        final account = pick(
          email: 'owner@example.com',
          password: 'pw',
          flag: 'on',
        );
        expect(account, isA<DemoEmailAccount>());
        expect(account.toString(), isNot(contains('owner@example.com')));
        expect(pick(email: 'owner@example.com', password: 'pw'), isNotNull);
      });

      test('the live flag alone signs in as seed store 010-0000-0001', () {
        final account = pick(flag: 'on');
        expect(account, isA<DemoSeedStoreAccount>());
        expect((account! as DemoSeedStoreAccount).phoneDigits, '01000000001');
      });
    });

    group('sign in', () {
      test(
        'the seed account uses the fake sign in email with password only',
        () async {
          final calls = <(String, String)>[];
          final token = SupabaseDemoAccessToken(
            const DemoSeedStoreAccount(),
            signIn: ({required email, required password}) async {
              calls.add((email, password));
              return (accessToken: 'seed-token', expiresAt: null);
            },
          );
          expect(await token.get(), 'seed-token');
          expect(calls, hasLength(1));
          expect(calls.single.$1, 'phone-01000000001@example.com');
          expect(calls.single.$2, isNotEmpty);
        },
      );

      test(
        'the owner account signs in with its own email and password',
        () async {
          final calls = <(String, String)>[];
          final token = SupabaseDemoAccessToken(
            const DemoEmailAccount('owner@example.com', 'owner-pw'),
            signIn: ({required email, required password}) async {
              calls.add((email, password));
              return (accessToken: 'owner-token', expiresAt: null);
            },
          );
          expect(await token.get(), 'owner-token');
          expect(calls, [('owner@example.com', 'owner-pw')]);
        },
      );

      test('signs in once and reuses the token until forgotten', () async {
        var count = 0;
        final expiresAt =
            DateTime.now()
                .add(const Duration(hours: 1))
                .millisecondsSinceEpoch ~/
            1000;
        final token = SupabaseDemoAccessToken(
          const DemoSeedStoreAccount(),
          signIn: ({required email, required password}) async {
            count++;
            return (accessToken: 't$count', expiresAt: expiresAt);
          },
        );
        expect(await Future.wait([token.get(), token.get()]), ['t1', 't1']);
        expect(await token.get(), 't1');
        token.forget();
        expect(await token.get(), 't2');
        expect(count, 2);
      });

      test('signs in again when the token is about to expire', () async {
        var count = 0;
        final soon =
            DateTime.now()
                .add(const Duration(seconds: 10))
                .millisecondsSinceEpoch ~/
            1000;
        final token = SupabaseDemoAccessToken(
          const DemoSeedStoreAccount(),
          signIn: ({required email, required password}) async {
            count++;
            return (accessToken: 't$count', expiresAt: soon);
          },
        );
        await token.get();
        await token.get();
        expect(count, 2);
      });

      for (final (label, result) in <(String, Object?)>[
        ('no session', null),
        (
          'a sign in error',
          StateError('invalid_credentials owner@example.com'),
        ),
      ]) {
        test('maps $label to unreachable', () async {
          final token = SupabaseDemoAccessToken(
            const DemoEmailAccount('owner@example.com', 'pw'),
            signIn: ({required email, required password}) async {
              if (result != null) throw result;
              return null;
            },
          );
          await expectLater(
            token.get(),
            throwsA(
              isA<DemoNaverSearchException>().having(
                (e) => e.problem,
                'problem',
                DemoNaverSearchProblem.unreachable,
              ),
            ),
          );
        });
      }
    });

    test('the default search is the fake one without build defines', () {
      // 테스트는 정의값 없이 돌므로 실제 검색이 켜지지 않는다.
      expect(DemoLiveConfig.enabled, isFalse);
      expect(demoNaverSearch, isA<FakeDemoNaverSearch>());
    });
  });
}

import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/features/store_onboarding/domain/naver_place.dart';
import 'package:cora/features/store_onboarding/domain/store_repository.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_links_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_manual_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_page_preview_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_store_repository.dart';
import 'store_app_harness.dart';

Finder _name() => find.byKey(const ValueKey('storeNaver.name'));
Finder _area() => find.byKey(const ValueKey('storeNaver.area'));
Finder _primary() => find.byKey(const ValueKey('storeNaver.primary'));
Finder _row(NaverPlace place) =>
    find.byKey(ValueKey('storeNaver.result.${place.placeKey}'));

/// 캔버스 N2의 견본: 같은 이름 둘(성수점·합정점)과 다른 이름 하나.
const _canvasResults = [
  NaverPlace(
    placeKey: 'k1',
    name: '한그릇 라멘',
    category: '라멘',
    address: '서울 성동구 성수이로 100',
    branchLabel: '성수점',
  ),
  NaverPlace(
    placeKey: 'k2',
    name: '한그릇 라멘',
    category: '라멘',
    address: '서울 마포구 양화로 45',
    branchLabel: '합정점',
  ),
  NaverPlace(
    placeKey: 'k3',
    name: '한그릇 분식',
    category: '분식',
    address: '서울 성동구 아차산로 33',
  ),
];

/// 후보 다섯에 이름·주소가 모두 긴 경우.
final _longResults = [
  for (var i = 1; i <= 5; i++)
    NaverPlace(
      placeKey: 'long$i',
      name: '한그릇 라멘 성수동 본점 이름이 아주아주 길어서 두 줄로 넘어가는 가게 $i호',
      category: '일식 라멘 전문점',
      address: '서울특별시 성동구 성수이로 크리에이티브 센터 지하 1층 B101호 아주 긴 도로명 주소 $i',
      branchLabel: '성수 본점 $i',
    ),
];

bool _enabled(WidgetTester tester, Finder finder) =>
    tester.getSemantics(finder).getSemanticsData().flagsCollection.isEnabled ==
    ui.Tristate.isTrue;

Color? _fill(WidgetTester tester, Finder within) {
  final box = find
      .descendant(of: within, matching: find.byType(DecoratedBox))
      .first;
  return (tester.widget<DecoratedBox>(box).decoration as BoxDecoration).color;
}

Color? _textColor(WidgetTester tester, Finder text) =>
    tester.widget<Text>(text).style?.color;

/// 후보 줄의 이름 글자(지점 알약을 뺀 글자) 목록.
List<String> _nameLines() => [
  for (final widget in find.byType(Text).evaluate().map((e) => e.widget))
    if (widget is Text && widget.textSpan != null)
      widget.textSpan!.toPlainText(includePlaceholders: false),
];

bool _isButton(WidgetTester tester, Finder finder) =>
    tester.getSemantics(finder).getSemanticsData().flagsCollection.isButton;

bool _canTap(WidgetTester tester, Finder finder) => tester
    .getSemantics(finder)
    .getSemanticsData()
    .hasAction(ui.SemanticsAction.tap);

Future<void> _open(WidgetTester tester, {FakeStoreRepository? stores}) =>
    pumpStoreApp(tester, stores: stores ?? FakeStoreRepository());

Future<void> _search(
  WidgetTester tester, {
  String name = '한그릇',
  String? area,
}) async {
  await tester.enterText(_name(), name);
  if (area != null) await tester.enterText(_area(), area);
  await tester.pump();
  await tester.tap(find.text('네이버에서 찾기'));
  await tester.pumpAndSettle();
}

void _useDark(WidgetTester tester) {
  tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
  addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
}

void _useLargeText(WidgetTester tester) {
  tester.platformDispatcher.textScaleFactorTestValue = 1.3;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
}

/// `SHOTS=1`이면 build/naver_shots/에 화면 전체 그림을 남긴다(눈으로 시안과 대조할 때).
Future<void> _shot(WidgetTester tester, String name) async {
  if (Platform.environment['SHOTS'] != '1') return;
  await tester.runAsync(() async {
    final layer = tester.binding.renderViews.first.debugLayer! as OffsetLayer;
    final image = await layer.toImage(
      // 루트 레이어는 이미 기기 픽셀(390 x 844의 3배) 단위다.
      Offset.zero & const Size(1170, 2532),
      pixelRatio: 1,
    );
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    final file = File('build/naver_shots/$name.png');
    await file.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(loadAppFonts);

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';
    final colors = dark ? CoraColors.dark : CoraColors.light;

    testWidgets(
      'shows the first screen with a disabled search button and two links ($mode)',
      (tester) async {
        final semantics = tester.ensureSemantics();
        if (dark) _useDark(tester);
        await _open(tester);

        expect(topPath(tester), AppRoutes.storeOnboardingSearch);
        expect(find.byType(StoreNaverSearchPage), findsOneWidget);
        expect(find.bySemanticsLabel(RegExp('^가게 등록')), findsOneWidget);
        expect(find.text('1 / 3'), findsOneWidget);
        expect(find.text('네이버에서 내 가게를 찾아요.'), findsOneWidget);
        expect(
          find.text('가게 이름을 넣으면 네이버 지도에 있는 정보로 가게 페이지를 만들어 드려요.'),
          findsOneWidget,
        );
        expect(find.text('가게 이름'), findsOneWidget);
        expect(find.text('동네 · 선택'), findsOneWidget);
        expect(find.text('예) 한그릇 라멘'), findsOneWidget);
        expect(find.text('예) 성수동'), findsOneWidget);
        expect(
          find.text(
            '가져오는 건 가게 이름·업종·주소예요. 사진, 메뉴, 영업시간은 네이버에서 가져올 수 없어서 다음 화면에서 직접 채워 주세요. 공개된 정보만 사용해요.',
          ),
          findsOneWidget,
        );
        expect(find.text('네이버에서 찾기'), findsOneWidget);
        expect(_enabled(tester, _primary()), isFalse);
        expect(find.text('링크로 시작하기'), findsOneWidget);
        expect(find.text('직접 입력'), findsOneWidget);

        // 색: 입력 칸·안내 상자는 surface, 꺼진 버튼은 subtle 바탕에 text2 글자(캔버스 N1).
        expect(
          (tester
                      .widget<DecoratedBox>(
                        find
                            .ancestor(
                              of: _name(),
                              matching: find.byType(DecoratedBox),
                            )
                            .first,
                      )
                      .decoration
                  as BoxDecoration)
              .color,
          colors.surface,
        );
        expect(_fill(tester, _primary()), colors.subtleAction);
        expect(_textColor(tester, find.text('네이버에서 찾기')), colors.textSecondary);
        // 아래 16진수는 시안(N1, DarkN1)의 CSS 변수 값이다. 토큰이 시안에서 벗어나면 알리려고 일부러 다시 적었다.
        expect(
          colors.surface,
          dark ? const Color(0xFF1C1E22) : const Color(0xFFF8F9FA),
        );
        expect(
          colors.subtleAction,
          dark ? const Color(0xFF2A2D33) : const Color(0xFFF2F3F5),
        );

        // 이름을 넣으면 켜지고 라임이 된다.
        await tester.enterText(_name(), '한그릇');
        await tester.pumpAndSettle();
        expect(_enabled(tester, _primary()), isTrue);
        expect(_fill(tester, _primary()), colors.accent);
        expect(_textColor(tester, find.text('네이버에서 찾기')), colors.onAccent);
        semantics.dispose();
      },
    );
  }

  testWidgets('searches with the typed name and area and shows the results', (
    tester,
  ) async {
    final stores = FakeStoreRepository()..naverPlaces = _canvasResults;
    await _open(tester, stores: stores);

    await _search(tester, name: ' 한그릇 ', area: '성수동');

    expect(stores.naverSearches.single.name, '한그릇');
    expect(stores.naverSearches.single.area, '성수동');
    expect(find.text('3곳을 찾았어요'), findsOneWidget);
  });

  testWidgets('keeps the search button off while searching', (tester) async {
    final semantics = tester.ensureSemantics();
    final hold = Completer<void>();
    final stores = FakeStoreRepository()..holdNaverSearch = hold;
    await _open(tester, stores: stores);
    await tester.enterText(_name(), '한그릇');
    await tester.pump();

    await tester.tap(find.text('네이버에서 찾기'));
    await tester.pump();

    expect(find.text('찾는 중이에요'), findsOneWidget);
    expect(_enabled(tester, _primary()), isFalse);

    hold.complete();
    await tester.pumpAndSettle();
    expect(find.text('찾는 중이에요'), findsNothing);
    semantics.dispose();
  });

  testWidgets('shows the unreachable message and keeps the input', (
    tester,
  ) async {
    final stores = FakeStoreRepository()..failNaverSearch = true;
    await _open(tester, stores: stores);

    await _search(tester, name: '한그릇', area: '성수동');

    expect(find.text('네이버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요.'), findsOneWidget);
    expect(find.text('한그릇'), findsOneWidget);
    expect(find.text('성수동'), findsOneWidget);
    expect(find.text('네이버에서 찾기'), findsOneWidget);
  });

  testWidgets('shows the same message when the search is over the limit', (
    tester,
  ) async {
    final stores = FakeStoreRepository()
      ..failNaverSearch = true
      ..naverSearchFailure = const StoreFailure(isRateLimited: true);
    await _open(tester, stores: stores);

    await _search(tester);

    expect(find.text('네이버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요.'), findsOneWidget);
  });

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';
    final colors = dark ? CoraColors.dark : CoraColors.light;

    testWidgets('shows branch guidance when two results share a name ($mode)', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      if (dark) _useDark(tester);
      final stores = FakeStoreRepository()..naverPlaces = _canvasResults;
      await _open(tester, stores: stores);

      await _search(tester);

      expect(find.text('3곳을 찾았어요'), findsOneWidget);
      expect(find.text('같은 이름의 가게가 2곳 있어요. 내 가게를 골라 주세요.'), findsOneWidget);
      // 위쪽 요약 줄: 찾은 이름과 `다시 찾기`.
      expect(find.text('한그릇'), findsOneWidget);
      expect(find.text('다시 찾기'), findsOneWidget);
      expect(find.text('성수점'), findsOneWidget);
      expect(find.text('합정점'), findsOneWidget);
      expect(find.text('라멘 · 서울 성동구 성수이로 100'), findsOneWidget);
      expect(find.text('라멘 · 서울 마포구 양화로 45'), findsOneWidget);
      expect(find.text('분식 · 서울 성동구 아차산로 33'), findsOneWidget);
      expect(find.text('이 가게로 페이지 만들기'), findsOneWidget);
      expect(find.text('네이버 지도 정보예요.'), findsOneWidget);
      // 처음에는 아무것도 고르지 않아 버튼이 꺼져 있다.
      expect(_enabled(tester, _primary()), isFalse);
      expect(_fill(tester, _primary()), colors.subtleAction);

      await tester.tap(find.text('합정점'));
      await tester.pumpAndSettle();
      expect(_enabled(tester, _primary()), isTrue);
      expect(_fill(tester, _primary()), colors.accent);
      // 고른 줄은 체크가 켜지고 2px 글자색 테두리가 둘린다.
      final ring =
          (tester
                      .widget<DecoratedBox>(
                        find
                            .descendant(
                              of: _row(_canvasResults[1]),
                              matching: find.byType(DecoratedBox),
                            )
                            .first,
                      )
                      .decoration
                  as BoxDecoration)
              .boxShadow;
      expect(ring?.single.spreadRadius, 2);
      expect(ring?.single.color, colors.text);
      semantics.dispose();
    });
  }

  testWidgets('shows only the plain guide when no names are shared', (
    tester,
  ) async {
    final stores = FakeStoreRepository()
      ..naverPlaces = [_canvasResults[0], _canvasResults[2]];
    await _open(tester, stores: stores);

    await _search(tester);

    expect(find.text('2곳을 찾았어요'), findsOneWidget);
    expect(find.text('내 가게를 골라 주세요.'), findsOneWidget);
    expect(find.textContaining('같은 이름의 가게가'), findsNothing);
  });

  testWidgets('goes back to the input with the typed values from retry', (
    tester,
  ) async {
    final stores = FakeStoreRepository()..naverPlaces = _canvasResults;
    await _open(tester, stores: stores);
    await _search(tester, name: '한그릇', area: '성수동');

    await tester.tap(find.text('다시 찾기'));
    await tester.pumpAndSettle();

    expect(find.text('네이버에서 내 가게를 찾아요.'), findsOneWidget);
    expect(find.text('한그릇'), findsOneWidget);
    expect(find.text('성수동'), findsOneWidget);
  });

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';

    testWidgets('shows the empty state with retry and the two links ($mode)', (
      tester,
    ) async {
      if (dark) _useDark(tester);
      final stores = FakeStoreRepository()..naverPlaces = const [];
      await _open(tester, stores: stores);

      await _search(tester, name: '달빛 공방');

      expect(find.text('찾지 못했어요.'), findsOneWidget);
      expect(
        find.text('동네를 함께 넣으면 더 잘 찾아요. 네이버 지도에 없는 가게는 링크나 직접 입력으로 시작할 수 있어요.'),
        findsOneWidget,
      );
      expect(find.text('달빛 공방'), findsOneWidget);
      // 위쪽 요약 줄과 아래 버튼에 `다시 찾기`가 하나씩 있다.
      expect(find.text('다시 찾기'), findsNWidgets(2));
      expect(find.text('링크로 시작하기'), findsOneWidget);
      expect(find.text('직접 입력'), findsOneWidget);

      await tester.tap(
        find.descendant(of: _primary(), matching: find.text('다시 찾기')),
      );
      await tester.pumpAndSettle();

      expect(find.text('네이버에서 내 가게를 찾아요.'), findsOneWidget);
      expect(find.text('달빛 공방'), findsOneWidget);
    });
  }

  testWidgets(
    'shows the base name with one branch chip when the title carries the tail',
    (tester) async {
      final semantics = tester.ensureSemantics();
      // 실제 응답 모양: name `한그릇 라멘 성수점`, branchLabel `성수점`.
      final stores = FakeStoreRepository()..naverPlaces = sampleNaverPlaces;
      await _open(tester, stores: stores);

      await _search(tester, name: '한그릇 라멘');

      expect(find.text('같은 이름의 가게가 2곳 있어요. 내 가게를 골라 주세요.'), findsOneWidget);
      // 이름 줄은 지점을 뗀 이름이고, 지점은 알약 하나로만 보인다.
      expect(_nameLines(), ['한그릇 라멘', '한그릇 라멘']);
      expect(find.text('성수점'), findsOneWidget);
      expect(find.text('합정점'), findsOneWidget);
      expect(find.textContaining('한그릇 라멘 성수점'), findsNothing);
      expect(
        tester.getSemantics(_row(sampleNaverPlaces[0])).label,
        '한그릇 라멘 성수점 라멘 서울 성동구 성수이로 100',
      );
      semantics.dispose();
    },
  );

  testWidgets(
    'keeps the name when the branch label is missing or does not match',
    (tester) async {
      final stores = FakeStoreRepository()
        ..naverPlaces = const [
          NaverPlace(
            placeKey: 'p1',
            name: '스타벅스 성수역점',
            address: '서울 성동구 아차산로 1',
            branchLabel: '성수역점',
          ),
          // 지점 라벨이 없다.
          NaverPlace(
            placeKey: 'p2',
            name: '스타벅스 서울숲',
            address: '서울 성동구 서울숲길 2',
          ),
          // 꼬리가 이름과 안 맞는다.
          NaverPlace(
            placeKey: 'p3',
            name: '스타벅스 뚝섬',
            address: '서울 성동구 뚝섬로 3',
            branchLabel: '뚝섬역점',
          ),
        ];
      await _open(tester, stores: stores);

      await _search(tester, name: '스타벅스');

      expect(_nameLines(), ['스타벅스', '스타벅스 서울숲', '스타벅스 뚝섬']);
      expect(find.text('성수역점'), findsOneWidget);
      expect(find.text('뚝섬역점'), findsOneWidget);
      // 이름이 모두 달라 지점 안내는 없다.
      expect(find.text('내 가게를 골라 주세요.'), findsOneWidget);
    },
  );

  testWidgets('exposes the links and retry as labeled buttons', (tester) async {
    final semantics = tester.ensureSemantics();
    final hold = Completer<void>();
    final stores = FakeStoreRepository()..holdNaverSearch = hold;
    await _open(tester, stores: stores);

    // 켜진 상태(N1).
    for (final label in ['링크로 시작하기', '직접 입력']) {
      expect(find.bySemanticsLabel(label), findsOneWidget);
      expect(_isButton(tester, find.bySemanticsLabel(label)), isTrue);
      expect(_canTap(tester, find.bySemanticsLabel(label)), isTrue);
    }

    // 찾는 중에는 같은 이름으로 읽히지만 누를 수 없다.
    await tester.enterText(_name(), '한그릇 라멘');
    await tester.pump();
    await tester.tap(find.text('네이버에서 찾기'));
    await tester.pump();
    for (final label in ['링크로 시작하기', '직접 입력']) {
      expect(_isButton(tester, find.bySemanticsLabel(label)), isTrue);
      expect(_canTap(tester, find.bySemanticsLabel(label)), isFalse);
    }
    hold.complete();
    await tester.pumpAndSettle();

    // 결과(N2)의 위쪽 `다시 찾기`.
    expect(find.bySemanticsLabel('다시 찾기'), findsOneWidget);
    expect(_isButton(tester, find.bySemanticsLabel('다시 찾기')), isTrue);
    expect(_canTap(tester, find.bySemanticsLabel('다시 찾기')), isTrue);

    // 결과 없음(N3): 위쪽 줄과 아래 버튼, 두 줄 링크가 모두 이름을 가진다.
    stores.naverPlaces = const [];
    await tester.tap(find.bySemanticsLabel('다시 찾기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('네이버에서 찾기'));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('다시 찾기'), findsNWidgets(2));
    expect(find.bySemanticsLabel('링크로 시작하기'), findsOneWidget);
    expect(find.bySemanticsLabel('직접 입력'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('ignores retry and selection while creating', (tester) async {
    final semantics = tester.ensureSemantics();
    final hold = Completer<void>();
    final stores = FakeStoreRepository()
      ..naverPlaces = sampleNaverPlaces
      ..holdCreateFromNaver = hold;
    await _open(tester, stores: stores);
    await _search(tester, name: '한그릇 라멘');
    await tester.tap(find.text('성수점'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('이 가게로 페이지 만들기'));
    await tester.pump();
    expect(find.text('가게 페이지를 만드는 중이에요'), findsOneWidget);

    // 만드는 동안 `다시 찾기`와 다른 후보 줄은 눌러도 아무 일이 없고 누를 수 없는 것으로 읽힌다.
    expect(_canTap(tester, find.bySemanticsLabel('다시 찾기')), isFalse);
    expect(_canTap(tester, _row(sampleNaverPlaces[1])), isFalse);
    await tester.tap(find.text('다시 찾기'));
    await tester.pump();
    await tester.tap(find.text('합정점'));
    await tester.pump();

    expect(find.text('2곳을 찾았어요'), findsOneWidget);
    expect(find.text('네이버에서 내 가게를 찾아요.'), findsNothing);
    expect(
      tester
          .getSemantics(_row(sampleNaverPlaces[0]))
          .getSemanticsData()
          .flagsCollection
          .isChecked,
      ui.CheckedState.isTrue,
    );
    expect(
      tester
          .getSemantics(_row(sampleNaverPlaces[1]))
          .getSemanticsData()
          .flagsCollection
          .isChecked,
      ui.CheckedState.isFalse,
    );

    hold.complete();
    await tester.pumpAndSettle();
    // 보낸 후보 그대로 만들어지고 A3으로 간다.
    expect(stores.naverCreates.single.placeKey, sampleNaverPlaces[0].placeKey);
    expect(topPath(tester), AppRoutes.storeOnboardingPage);
    semantics.dispose();
  });

  testWidgets('opens the two links below from the first screen', (
    tester,
  ) async {
    await _open(tester);

    await tester.tapOnText(find.textRange.ofSubstring('링크로 시작하기'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.storeOnboardingLinks);
    expect(find.byType(StoreLinksPage), findsOneWidget);

    // 뒤로 가면 N1이다.
    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.storeOnboardingSearch);

    await tester.tapOnText(find.textRange.ofSubstring('직접 입력'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.storeOnboardingManual);
    expect(find.byType(StoreManualPage), findsOneWidget);
  });

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';

    testWidgets('opens the taken sheet and closes it ($mode)', (tester) async {
      if (dark) _useDark(tester);
      final stores = FakeStoreRepository()
        ..naverPlaces = _canvasResults.sublist(0, 2)
        ..createFromNaverFailure = const StoreFailure(
          isConflict: true,
          isPlaceTaken: true,
        );
      await _open(tester, stores: stores);
      await _search(tester);
      await tester.tap(find.text('성수점'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('이 가게로 페이지 만들기'));
      await tester.pumpAndSettle();

      expect(find.text('이미 Cora에 등록된 가게예요.'), findsOneWidget);
      expect(
        find.text('같은 가게가 다른 계정으로 먼저 등록돼 있어요. 내 가게가 맞다면 문의해 주세요.'),
        findsOneWidget,
      );
      expect(find.text('닫기'), findsOneWidget);
      // 시트 뒤에는 결과 화면이 그대로다.
      expect(find.text('2곳을 찾았어요'), findsOneWidget);
      expect(topPath(tester), AppRoutes.storeOnboardingSearch);

      await tester.tap(find.text('닫기'));
      await tester.pumpAndSettle();

      expect(find.text('이미 Cora에 등록된 가게예요.'), findsNothing);
      expect(find.text('2곳을 찾았어요'), findsOneWidget);
      // 고른 후보도 그대로라 버튼이 켜져 있고, 다시 눌러도 같은 시트가 열린다.
      await tester.tap(find.text('이 가게로 페이지 만들기'));
      await tester.pumpAndSettle();
      expect(find.text('이미 Cora에 등록된 가게예요.'), findsOneWidget);
    });
  }

  testWidgets('shows the already published message', (tester) async {
    final stores = FakeStoreRepository()
      ..naverPlaces = _canvasResults
      ..createFromNaverFailure = const StoreFailure(isConflict: true);
    await _open(tester, stores: stores);
    await _search(tester);
    await tester.tap(find.text('성수점'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('이 가게로 페이지 만들기'));
    await tester.pumpAndSettle();

    expect(find.text('이미 공개한 가게는 다시 만들 수 없어요.'), findsOneWidget);
    expect(find.text('이미 Cora에 등록된 가게예요.'), findsNothing);
  });

  testWidgets('asks to search again when the chosen place is gone', (
    tester,
  ) async {
    final stores = FakeStoreRepository()
      ..naverPlaces = _canvasResults
      ..createFromNaverFailure = const StoreFailure(isNotFound: true);
    await _open(tester, stores: stores);
    await _search(tester, name: '한그릇', area: '성수동');
    await tester.tap(find.text('성수점'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('이 가게로 페이지 만들기'));
    await tester.pumpAndSettle();

    expect(find.text('가게를 다시 찾아 주세요.'), findsOneWidget);
    expect(find.text('네이버에서 내 가게를 찾아요.'), findsOneWidget);
    expect(find.text('한그릇'), findsOneWidget);
    expect(find.text('성수동'), findsOneWidget);
  });

  testWidgets('shows the create failure message and keeps the results', (
    tester,
  ) async {
    final stores = FakeStoreRepository()
      ..naverPlaces = _canvasResults
      ..createFromNaverFailure = const StoreFailure();
    await _open(tester, stores: stores);
    await _search(tester);
    await tester.tap(find.text('성수점'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('이 가게로 페이지 만들기'));
    await tester.pumpAndSettle();

    expect(find.text('가게를 만들지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(find.text('3곳을 찾았어요'), findsOneWidget);
  });

  testWidgets('navigates to the store page after creating', (tester) async {
    final semantics = tester.ensureSemantics();
    final hold = Completer<void>();
    final stores = FakeStoreRepository()
      ..naverPlaces = sampleNaverPlaces
      ..holdCreateFromNaver = hold;
    await _open(tester, stores: stores);
    await _search(tester, name: '한그릇 라멘', area: '성수동');
    await tester.tap(find.text('성수점'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('이 가게로 페이지 만들기'));
    await tester.pump();
    // 만드는 동안 버튼 글자가 바뀌고 누를 수 없다.
    expect(find.text('가게 페이지를 만드는 중이에요'), findsOneWidget);
    expect(_enabled(tester, _primary()), isFalse);

    hold.complete();
    await tester.pumpAndSettle();

    final sent = stores.naverCreates.single;
    expect(sent.name, '한그릇 라멘');
    expect(sent.area, '성수동');
    expect(sent.placeKey, sampleNaverPlaces.first.placeKey);
    expect(topPath(tester), AppRoutes.storeOnboardingPage);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);

    // 뒤로 가면 N2가 고른 채로 그대로다.
    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.storeOnboardingSearch);
    expect(find.text('2곳을 찾았어요'), findsOneWidget);
    expect(_enabled(tester, _primary()), isTrue);
    semantics.dispose();
  });

  testWidgets('exposes radio semantics for each result', (tester) async {
    final semantics = tester.ensureSemantics();
    final stores = FakeStoreRepository()..naverPlaces = _canvasResults;
    await _open(tester, stores: stores);
    await _search(tester);

    for (final place in _canvasResults) {
      final data = tester.getSemantics(_row(place)).getSemanticsData();
      expect(data.flagsCollection.isInMutuallyExclusiveGroup, isTrue);
      expect(data.flagsCollection.isChecked, ui.CheckedState.isFalse);
    }
    // 이름·지점·업종·주소를 한 번에 읽는다(캔버스 aria-label).
    expect(
      tester.getSemantics(_row(_canvasResults[0])).label,
      '한그릇 라멘 성수점 라멘 서울 성동구 성수이로 100',
    );
    expect(
      tester.getSemantics(_row(_canvasResults[2])).label,
      '한그릇 분식 분식 서울 성동구 아차산로 33',
    );

    await tester.tap(find.text('합정점'));
    await tester.pumpAndSettle();

    expect(
      tester
          .getSemantics(_row(_canvasResults[1]))
          .getSemanticsData()
          .flagsCollection
          .isChecked,
      ui.CheckedState.isTrue,
    );
    expect(
      tester
          .getSemantics(_row(_canvasResults[0]))
          .getSemanticsData()
          .flagsCollection
          .isChecked,
      ui.CheckedState.isFalse,
    );
    semantics.dispose();
  });

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';

    testWidgets(
      'lays out without overflow at text scale 1.3 and with five long results ($mode)',
      (tester) async {
        _useLargeText(tester);
        if (dark) _useDark(tester);
        final stores = FakeStoreRepository()..naverPlaces = _longResults;
        await _open(tester, stores: stores);
        expect(tester.takeException(), isNull);

        // 긴 이름과 긴 동네를 넣은 첫 화면.
        await tester.enterText(
          _name(),
          '한그릇 라멘 성수동 본점 이름이 아주아주 길어서 두 줄로 넘어가는 가게',
        );
        await tester.enterText(_area(), '성수동 서울숲 근처 아주 긴 동네 이름');
        await tester.pump();
        expect(tester.takeException(), isNull);

        await tester.tap(find.text('네이버에서 찾기'));
        await tester.pumpAndSettle();
        expect(find.text('5곳을 찾았어요'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // 맨 아래 줄까지 끌어 올려도 넘치지 않는다.
        await tester.drag(find.text('5곳을 찾았어요'), const Offset(0, -600));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.tap(find.textContaining('성수 본점 5').first);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);

        // 결과 없음(위쪽 `다시 찾기`가 보이도록 맨 위로 되돌린다).
        await tester.drag(
          find.byType(SingleChildScrollView).first,
          const Offset(0, 1200),
        );
        await tester.pumpAndSettle();
        stores.naverPlaces = const [];
        await tester.tap(find.text('다시 찾기'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('네이버에서 찾기'));
        await tester.pumpAndSettle();
        expect(find.text('찾지 못했어요.'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // 이미 등록된 가게 시트.
        stores
          ..naverPlaces = _longResults
          ..createFromNaverFailure = const StoreFailure(
            isConflict: true,
            isPlaceTaken: true,
          );
        await tester.tap(
          find.descendant(of: _primary(), matching: find.text('다시 찾기')),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('네이버에서 찾기'));
        await tester.pumpAndSettle();
        await tester.tap(find.textContaining('성수 본점 1').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('이 가게로 페이지 만들기'));
        await tester.pumpAndSettle();
        expect(find.text('이미 Cora에 등록된 가게예요.'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('lays out on a small phone with large text', (tester) async {
    _useLargeText(tester);
    tester.view.physicalSize = const Size(1080, 1920);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final stores = FakeStoreRepository()..naverPlaces = _longResults;
    await _open(tester, stores: stores);
    expect(tester.takeException(), isNull);

    await _search(tester, name: '한그릇');

    expect(find.text('5곳을 찾았어요'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';

    // 눈으로 시안과 대조할 때만 돈다(`SHOTS=1`). 환경 변수가 없으면 건너뛴 것으로 보인다.
    testWidgets(
      'renders the four screens for a visual check ($mode)',
      (tester) async {
        if (dark) _useDark(tester);
        final stores = FakeStoreRepository()
          ..naverPlaces = _canvasResults
          ..createFromNaverFailure = const StoreFailure(
            isConflict: true,
            isPlaceTaken: true,
          );
        await _open(tester, stores: stores);
        // 시안과 같은 390 x 844로 맞춘다.
        useCanvasPhone(tester);
        await tester.pumpAndSettle();
        await _shot(tester, 'n1_$mode');

        await _search(tester, name: '한그릇');
        await tester.tap(find.text('성수점'));
        await tester.pumpAndSettle();
        await _shot(tester, 'n2_$mode');

        await tester.tap(find.text('이 가게로 페이지 만들기'));
        await tester.pumpAndSettle();
        await _shot(tester, 'n4_$mode');
        await tester.tap(find.text('닫기'));
        await tester.pumpAndSettle();

        stores.naverPlaces = const [];
        await tester.tap(find.text('다시 찾기'));
        await tester.pumpAndSettle();
        await tester.enterText(_name(), '달빛 공방');
        await tester.tap(find.text('네이버에서 찾기'));
        await tester.pumpAndSettle();
        await _shot(tester, 'n3_$mode');
      },
      skip: Platform.environment['SHOTS'] != '1',
    );
  }
}

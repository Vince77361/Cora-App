import 'package:cora/core/navigation/cora_hero_tag.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/presentation/widgets/store_pair_card.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import 'fake_discovery_repository.dart';

Future<void> _pump(
  WidgetTester tester, {
  required StoreCard first,
  required StoreCard second,
  void Function(StoreCard)? onOpenStore,
  double textScale = 1,
  ThemeData? theme,
}) async {
  // 덱 카드 한 장 크기(크리에이터 08의 카드 영역과 비슷한 358 x 520)를 준다.
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: theme ?? coraLightTheme,
      home: MediaQuery(
        data: MediaQueryData(
          size: const Size(390, 844),
          textScaler: TextScaler.linear(textScale),
        ),
        child: Scaffold(
          body: Center(
            child: SizedBox(
              width: 358,
              height: 520,
              child: StorePairCard(
                first: first,
                second: second,
                onOpenStore: onOpenStore ?? (_) {},
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

void main() {
  setUpAll(loadAppFonts);

  for (final dark in [false, true]) {
    final mode = dark ? 'dark' : 'light';
    final theme = dark ? coraDarkTheme : coraLightTheme;

    group('StorePairCard ($mode)', () {
      testWidgets('shows two stores with name reward line and region chip', (
        tester,
      ) async {
        await _pump(
          tester,
          theme: theme,
          first: discoveryStore('s1', name: '한그릇 라멘', otherSido: '부산'),
          second: discoveryStore(
            's2',
            name: '성수 베이커리',
            rewardLine: '시식권 + 조회수 수당',
          ),
        );

        expect(find.text('마음에 드는 가게를 눌러 보세요'), findsOneWidget);
        expect(find.text('VS'), findsNothing);
        expect(find.text('한그릇 라멘'), findsOneWidget);
        expect(find.text('성수 베이커리'), findsOneWidget);
        expect(find.text('식사권 + 조회수 수당'), findsOneWidget);
        expect(find.text('시식권 + 조회수 수당'), findsOneWidget);
        // 다른 시·도 표지는 otherSido가 있는 반쪽에만 붙는다.
        expect(find.text('부산'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('shares the store hero tag of each half', (tester) async {
        await _pump(
          tester,
          theme: theme,
          first: discoveryStore('s1'),
          second: discoveryStore('s2'),
        );

        final tags = tester
            .widgetList<Hero>(find.byType(Hero))
            .map((h) => h.tag)
            .toSet();
        expect(tags, {
          CoraHeroTag.of('store', 's1'),
          CoraHeroTag.of('store', 's2'),
        });
      });
    });
  }

  testWidgets('calls onOpenStore with the tapped half', (tester) async {
    final opened = <String>[];
    await _pump(
      tester,
      first: discoveryStore('s1', name: '한그릇 라멘'),
      second: discoveryStore('s2', name: '성수 베이커리'),
      onOpenStore: (card) => opened.add(card.store.id),
    );

    await tester.tap(find.text('성수 베이커리'));
    await tester.pump();
    await tester.tap(find.text('한그릇 라멘'));
    await tester.pump();

    expect(opened, ['s2', 's1']);
  });

  testWidgets('exposes two buttons for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(
      tester,
      first: discoveryStore('s1', name: '한그릇 라멘', otherSido: '부산'),
      second: discoveryStore('s2', name: '성수 베이커리'),
    );

    final buttons = find.bySemanticsLabel(RegExp(r'^(한그릇 라멘|성수 베이커리),'));
    expect(buttons, findsNWidgets(2));
    final first = tester.getSemantics(
      find.bySemanticsLabel(RegExp(r'^한그릇 라멘,')),
    );
    expect(first.label, '한그릇 라멘, 식사권 + 조회수 수당, 부산');
    expect(first.hint, '두 번 눌러 가게 자세히 보기');
    expect(first.flagsCollection.isButton, isTrue);
    final second = tester.getSemantics(
      find.bySemanticsLabel(RegExp(r'^성수 베이커리,')),
    );
    expect(second.label, '성수 베이커리, 식사권 + 조회수 수당');
    expect(second.flagsCollection.isButton, isTrue);
    // 전체 라벨.
    expect(find.bySemanticsLabel('가게 두 곳'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('ellipsizes long names at text scale 1.3 without overflow', (
    tester,
  ) async {
    for (final theme in [coraLightTheme, coraDarkTheme]) {
      await _pump(
        tester,
        theme: theme,
        textScale: 1.3,
        first: discoveryStore(
          's1',
          name: '아주아주아주아주 긴 이름을 가진 성수동의 수제 라멘 전문점 한그릇',
          rewardLine: '식사권 + 조회수 수당 + 추가 음료 제공 + 재방문 할인 쿠폰 + 사진 촬영 보조',
          otherSido: '제주특별자치도',
        ),
        second: discoveryStore(
          's2',
          name: '또 다른 아주아주아주 긴 이름의 베이커리 겸 카페 겸 브런치 가게',
          rewardLine: '시식권 + 조회수 수당 + 포장 선물세트 + 다음 방문 음료 쿠폰 증정 + 촬영 도우미',
        ),
      );
      expect(tester.takeException(), isNull);

      // 이름은 1줄, 보상은 2줄을 넘지 않는다.
      for (final text in tester.widgetList<Text>(find.byType(Text))) {
        if (text.data != null && text.data!.contains('긴 이름')) {
          expect(text.maxLines, 1);
          expect(text.overflow, TextOverflow.ellipsis);
        }
        if (text.data != null && text.data!.contains('식사권')) {
          expect(text.maxLines, 2);
        }
      }
    }
  });

  testWidgets('keeps the longest real sido chip on one line at 1.3x', (
    tester,
  ) async {
    for (final theme in [coraLightTheme, coraDarkTheme]) {
      await _pump(
        tester,
        theme: theme,
        textScale: 1.3,
        first: discoveryStore('s1', name: '한그릇 라멘', otherSido: '제주특별자치도'),
        second: discoveryStore('s2', name: '성수 베이커리'),
      );

      // 칩 글자가 한 줄이면 높이가 한 줄(12 * 1.3 배 글자)에 맞는다. 두 줄로 접히면 위쪽 표지를 밀어낸다.
      final chip = find.text('제주특별자치도');
      expect(chip, findsOneWidget);
      final line = tester.getSize(find.text('성수 베이커리')).height;
      expect(tester.getSize(chip).height, lessThan(line));
      // 글자가 잘리지 않고 다 보인다(말줄임이 아니라 한 줄로 들어간다).
      final paragraph = tester.renderObject<RenderParagraph>(chip);
      expect(paragraph.didExceedMaxLines, isFalse);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('keeps each half taller than 44', (tester) async {
    await _pump(
      tester,
      first: discoveryStore('s1', name: '한그릇 라멘'),
      second: discoveryStore('s2', name: '성수 베이커리'),
    );

    for (final id in ['s1', 's2']) {
      final half = find.byKey(ValueKey('store-pair-half-$id'));
      expect(half, findsOneWidget);
      expect(tester.getSize(half).height, greaterThan(44));
    }
  });
}

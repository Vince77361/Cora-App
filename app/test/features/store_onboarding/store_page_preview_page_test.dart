import 'dart:io';
import 'dart:ui' as ui;

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/core/ui/cora_secondary_button.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart';
import 'package:cora/features/store_onboarding/domain/source_link.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_edit_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_page_preview_page.dart';
import 'package:cora/features/store_onboarding/presentation/widgets/naver_filled_tag.dart';
import 'package:cora/features/store_onboarding/presentation/widgets/store_icons.dart';
import 'package:cora/features/store_onboarding/presentation/widgets/tags_edit_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_share_launcher.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_store_repository.dart';
import 'store_app_harness.dart';

Future<FakeStoreRepository> _pumpPage(
  WidgetTester tester, [
  FakeStoreRepository? stores,
  FakeShareLauncher? share,
]) async {
  final repo = stores ?? FakeStoreRepository(store: sampleStore());
  await pumpStoreApp(tester, stores: repo, share: share);
  return repo;
}

Color? _textColor(WidgetTester tester, String text) =>
    tester.renderObject<RenderParagraph>(find.text(text)).text.style?.color;

/// 공유 글자(`공유`)의 불투명도. 켜지면 1, 등록 중이면 흐리다.
double _shareOpacity(WidgetTester tester) => tester
    .widget<Opacity>(
      find.ancestor(of: find.text('공유'), matching: find.byType(Opacity)).first,
    )
    .opacity;

MyStore _published({String? publicUrl = 'cora.page/l/hangeureut-ramen'}) =>
    sampleStore(
      status: StoreStatus.published,
      step: StoreOnboardingStep.done,
      publicUrl: publicUrl,
    );

const _naverChip = '네이버에서 가져왔어요';
const _naverNotice = '네이버 지도에서 가져온 칸에는 ‘네이버’ 표시가 붙어요. 고치면 표시가 사라져요.';
const _photoPrompt = '사진을 올려 주세요';

/// 가게 페이지에 붙은 "네이버" 표시 수.
Finder _tags() => find.byType(NaverFilledTag);

Finder _addressRow() => find.byKey(const ValueKey('storePage.address'));

/// 391 x 844가 아니라 시안과 같은 390 x 844로 맞추고 네이버로 만든 가게를 연다.
Future<FakeStoreRepository> _pumpNaver(
  WidgetTester tester, {
  MyStore? store,
}) async {
  final repo = FakeStoreRepository(store: store ?? naverStore());
  await pumpStoreApp(tester, stores: repo);
  useCanvasPhone(tester);
  await tester.pumpAndSettle();
  return repo;
}

/// `SHOTS=1`이면 build/naver_shots/에 화면 전체 그림을 남긴다(눈으로 시안과 대조할 때).
Future<void> _shot(WidgetTester tester, String name) async {
  if (Platform.environment['SHOTS'] != '1') return;
  await tester.runAsync(() async {
    final layer = tester.binding.renderViews.first.debugLayer! as OffsetLayer;
    final image = await layer.toImage(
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

  testWidgets('resumes on the store page for a store saved at PAGE', (
    tester,
  ) async {
    await _pumpPage(tester);

    expect(currentPath(tester), AppRoutes.storeOnboardingPage);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);
  });

  testWidgets('shows the canvas copy and the auto-filled values', (
    tester,
  ) async {
    await _pumpPage(tester);

    expect(find.text('가게 등록'), findsNothing);
    expect(find.bySemanticsLabel('가게 등록'), findsOneWidget);
    expect(find.text('2 / 2'), findsOneWidget);
    expect(find.text('링크에서 자동으로 만들었어요'), findsOneWidget);
    expect(find.text('라멘집, 성수동'), findsOneWidget);
    expect(find.text('한그릇 라멘'), findsOneWidget);
    for (final label in ['대표 메뉴', '영업시간', '좌석', '찍기 좋은 시간']) {
      expect(find.text(label), findsOneWidget);
    }
    expect(find.text('돈코츠 라멘 11,000원'), findsOneWidget);
    expect(find.text('11:30 – 21:00'), findsOneWidget);
    expect(find.text('18석, 바 좌석'), findsOneWidget);
    expect(find.text('오후 3시 – 5시'), findsOneWidget);
    expect(find.text('이런 가게가 맞나요? · 탭해서 고치기'), findsOneWidget);
    expect(find.text('고치기'), findsOneWidget);
    // 옛 버튼과 옛 소개 상자의 제목은 없다.
    expect(find.text('정보 고치기'), findsNothing);
    expect(find.text('이대로 다음'), findsNothing);
    expect(find.text('크리에이터에게 보여줄 소개'), findsNothing);
    expect(find.text('업종 분류'), findsNothing);
  });

  testWidgets('shows "아직 없어요" for empty fields', (tester) async {
    final store = MyStore(
      id: 'store-1',
      status: StoreStatus.draft,
      onboardingStep: StoreOnboardingStep.page,
      industry: IndustryCategory.foodCafe,
      name: '한그릇 라멘',
      regionSido: '서울특별시',
    );
    await _pumpPage(tester, FakeStoreRepository(store: store));

    expect(find.text('아직 없어요'), findsNWidgets(4));
  });

  testWidgets('has no auto-filled chip when the analysis read nothing', (
    tester,
  ) async {
    await _pumpPage(
      tester,
      FakeStoreRepository(store: sampleStore(sourceLinks: const [])),
    );
    expect(find.text('링크에서 자동으로 만들었어요'), findsNothing);
  });

  testWidgets(
    'A3 shows the public address and keeps share off until published',
    (tester) async {
      final share = FakeShareLauncher();
      await _pumpPage(tester, null, share);

      expect(
        find.textContaining(
          'cora.page/l/hangeureut-ramen · 공개 페이지',
          findRichText: true,
        ),
        findsOneWidget,
      );
      expect(find.text('공유'), findsOneWidget);
      expect(_shareOpacity(tester), lessThan(1));

      await tester.tap(find.text('공유'));
      await tester.pumpAndSettle();
      expect(share.shared, isEmpty);
    },
  );

  testWidgets('A3 hides the address row while the store has no name yet', (
    tester,
  ) async {
    await _pumpPage(
      tester,
      FakeStoreRepository(store: sampleStore(name: null, publicUrl: null)),
    );

    expect(find.text('공유'), findsNothing);
    expect(find.textContaining('공개 페이지', findRichText: true), findsNWidgets(1));
  });

  testWidgets('A3 shares the public address of a published store', (
    tester,
  ) async {
    final share = FakeShareLauncher();
    await _pumpPage(tester, FakeStoreRepository(store: _published()), share);
    routerOf(tester).push(AppRoutes.storePage);
    await tester.pumpAndSettle();

    expect(_shareOpacity(tester), 1);
    await tester.tap(find.text('공유'));
    await tester.pumpAndSettle();

    expect(share.shared, ['https://cora.page/l/hangeureut-ramen']);
  });

  testWidgets('A3 does not break when the share sheet cannot open', (
    tester,
  ) async {
    final share = FakeShareLauncher()..fail = true;
    await _pumpPage(tester, FakeStoreRepository(store: _published()), share);
    routerOf(tester).push(AppRoutes.storePage);
    await tester.pumpAndSettle();

    await tester.tap(find.text('공유'));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);
  });

  testWidgets('A3 writes the tags and customer phrases in one line', (
    tester,
  ) async {
    await _pumpPage(tester);

    expect(
      find.text(
        '#진한국물 #바좌석 #조용한오후 · 손님들이 자주 한 말: “국물이 진해요”, “혼밥하기 좋아요”. 공개 페이지에는 크리에이터 지원하기 버튼이 보여요.',
      ),
      findsOneWidget,
    );
  });

  testWidgets(
    'A3 leaves only the sentence when the store has no tags or phrases',
    (tester) async {
      await _pumpPage(
        tester,
        FakeStoreRepository(
          store: sampleStore(tags: const [], customerPhrases: const []),
        ),
      );

      expect(find.text('공개 페이지에는 크리에이터 지원하기 버튼이 보여요.'), findsOneWidget);
    },
  );

  testWidgets('A3 writes only what the store has when one of them is missing', (
    tester,
  ) async {
    await _pumpPage(
      tester,
      FakeStoreRepository(store: sampleStore(customerPhrases: const [])),
    );
    expect(
      find.text('#진한국물 #바좌석 #조용한오후. 공개 페이지에는 크리에이터 지원하기 버튼이 보여요.'),
      findsOneWidget,
    );
  });

  testWidgets('A3 edits a field in place from its row', (tester) async {
    await _pumpPage(tester);

    await tester.tap(find.text('영업시간'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.storeOnboardingEdit);
    expect(find.byType(StoreEditPage), findsOneWidget);
    final hours = tester.widget<TextField>(
      find.byKey(const ValueKey('storeEdit.hours')),
    );
    expect(hours.focusNode!.hasFocus, isTrue);

    await tester.tap(find.bySemanticsLabel('뒤로').last);
    await tester.pumpAndSettle();
    expect(find.byType(StoreEditPage), findsNothing);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);
  });

  testWidgets('A3 opens each of the four rows with the cursor in that field', (
    tester,
  ) async {
    const rows = {
      '대표 메뉴': 'signatureMenu',
      '좌석': 'seats',
      '찍기 좋은 시간': 'bestShootingTime',
    };
    for (final row in rows.entries) {
      await _pumpPage(tester);
      await tester.tap(find.text(row.key));
      await tester.pumpAndSettle();
      final field = tester.widget<TextField>(
        find.byKey(ValueKey('storeEdit.${row.value}')),
      );
      expect(field.focusNode!.hasFocus, isTrue, reason: row.key);
    }
  });

  testWidgets('A3 keeps the intro box readable for screen readers', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await _pumpPage(tester);

    final node = tester.getSemantics(
      find.bySemanticsLabel(RegExp('^이런 가게가 맞나요\\? · 탭해서 고치기')),
    );
    expect(node.label, contains('이런 가게가 맞나요? · 탭해서 고치기'));
    expect(node.value, contains('#진한국물 #바좌석 #조용한오후'));
    expect(node.value, contains('“국물이 진해요”, “혼밥하기 좋아요”'));
    expect(node.value, contains('공개 페이지에는 크리에이터 지원하기 버튼이 보여요.'));
    expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    semantics.dispose();
  });

  testWidgets('A3 edits the tags, phrases and recruit line in a sheet', (
    tester,
  ) async {
    final stores = await _pumpPage(tester);

    await tester.tap(find.text('고치기'));
    await tester.pumpAndSettle();

    expect(find.text('이런 가게가 맞나요?'), findsOneWidget);
    await tester.enterText(
      find.byKey(const ValueKey('tagsSheet.tags')),
      '#진한국물, 혼밥 #진한국물',
    );
    await tester.enterText(
      find.byKey(const ValueKey('tagsSheet.phrases')),
      '국물이 진해요\n\n 혼밥하기 좋아요 ',
    );
    await tester.enterText(
      find.byKey(const ValueKey('tagsSheet.recruitLine')),
      '조용한 오후에 찍어 주세요',
    );
    await tester.pump();
    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();

    final edit = stores.edits.single;
    expect(edit.tags, ['진한국물', '혼밥']);
    expect(edit.customerPhrases, ['국물이 진해요', '혼밥하기 좋아요']);
    expect(edit.recruitLine, '조용한 오후에 찍어 주세요');
    expect(find.text('이런 가게가 맞나요?'), findsNothing);
    expect(
      find.textContaining('#진한국물 #혼밥 · 손님들이 자주 한 말', findRichText: true),
      findsOneWidget,
    );
  });

  testWidgets('A3 opens the same sheet from the whole intro box', (
    tester,
  ) async {
    await _pumpPage(tester);

    await tester.tap(find.textContaining('#진한국물'));
    await tester.pumpAndSettle();

    expect(find.text('이런 가게가 맞나요?'), findsOneWidget);
  });

  testWidgets('A3 sheet blocks too many tags or too long phrases', (
    tester,
  ) async {
    await _pumpPage(tester);
    await tester.tap(find.text('고치기'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey('tagsSheet.tags')),
      '가 나 다 라 마 바',
    );
    await tester.pump();
    expect(find.text('꼬리표는 5개까지, 하나에 10자까지 쓸 수 있어요.'), findsOneWidget);
    expect(
      tester
          .widget<CoraPrimaryButton>(
            find.widgetWithText(CoraPrimaryButton, '저장'),
          )
          .onPressed,
      isNull,
    );

    await tester.enterText(find.byKey(const ValueKey('tagsSheet.tags')), '가 나');
    await tester.enterText(
      find.byKey(const ValueKey('tagsSheet.phrases')),
      '스물한 글자가 넘는 아주아주아주아주 긴 손님 문구예요',
    );
    await tester.pump();
    expect(find.text('자주 한 말은 3개까지, 하나에 20자까지 쓸 수 있어요.'), findsOneWidget);
  });

  testWidgets('A3 sheet toasts and keeps the values when saving fails', (
    tester,
  ) async {
    final stores = FakeStoreRepository(store: sampleStore())..failUpdate = true;
    await _pumpPage(tester, stores);
    await tester.tap(find.text('고치기'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey('tagsSheet.recruitLine')),
      '한 줄',
    );
    await tester.pump();

    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();

    // 시트가 열린 채 그 위에 토스트로만 뜨고, 시트의 저장 단추 위에는 남지 않는다.
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(TagsEditSheet),
        matching: find.text('저장하지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );
    expect(find.byType(TagsEditSheet), findsOneWidget);
    expect(find.text('한 줄'), findsOneWidget);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('A3 offers only creator recruiting and no AI draft step', (
    tester,
  ) async {
    await _pumpPage(tester);

    expect(find.text('AI로 직접 제작'), findsNothing);
    expect(find.text('크리에이터 모집'), findsOneWidget);
    expect(find.byType(CoraSecondaryButton), findsNothing);
    expect(find.byType(CoraPrimaryButton), findsOneWidget);
  });

  testWidgets(
    'puts the recruit button 16 from the sides and 32 from the bottom',
    (tester) async {
      await _pumpPage(tester);

      final recruit = find.byType(CoraPrimaryButton);
      final screen = tester.view.physicalSize / tester.view.devicePixelRatio;
      expect(tester.getSize(recruit).width, screen.width - 32);
      expect(tester.getTopLeft(recruit).dx, 16);
      // 시험 화면은 안전 영역이 없어서 아래 여백이 정확히 32다(안전 영역이 있으면 그 값이 더 크면 그걸 쓴다).
      expect(screen.height - tester.getBottomLeft(recruit).dy, 32);
    },
  );

  testWidgets('keeps the cover photo at 256 high', (tester) async {
    await _pumpPage(tester);

    final cover = find.bySemanticsLabel('가게 대표 사진');
    expect(tester.getSize(cover).height, 256);
  });

  testWidgets('keeps the recruit button at 58 high', (tester) async {
    await _pumpPage(tester);

    expect(tester.getSize(find.byType(CoraPrimaryButton)).height, 58);
  });

  testWidgets('goes from the store page straight to the terms step', (
    tester,
  ) async {
    final stores = await _pumpPage(tester);

    await tester.tap(find.text('크리에이터 모집'));
    await tester.pumpAndSettle();

    expect(stores.advanced, [StoreOnboardingStep.terms]);
    expect(topPath(tester), AppRoutes.storeOnboardingTerms);
    expect(find.text('1 / 3'), findsOneWidget);
  });

  testWidgets('stays on the page and toasts when saving the step fails', (
    tester,
  ) async {
    final stores = await _pumpPage(
      tester,
      FakeStoreRepository(store: sampleStore())..failAdvance = true,
    );

    await tester.tap(find.text('크리에이터 모집'));
    await tester.pumpAndSettle();

    expect(stores.advanced, [StoreOnboardingStep.terms]);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);
    // 문구는 토스트로만 뜬다. 모집 단추 위 본문에는 남지 않는다.
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(StorePagePreviewPage),
        matching: find.text('저장하지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );

    // 토스트가 사라진 뒤 같은 실패가 연달아 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(find.text('크리에이터 모집'));
    await tester.pumpAndSettle();
    expect(stores.advanced, hasLength(2));
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  for (final label in ['크리에이터 모집']) {
    testWidgets('"$label" without a name says so and opens the edit sheet', (
      tester,
    ) async {
      final stores = await _pumpPage(
        tester,
        FakeStoreRepository(store: sampleStore(name: null)),
      );
      expect(find.text('가게 이름을 넣어 주세요.'), findsNothing);

      await tester.tap(find.text(label));
      await tester.pumpAndSettle();

      expect(stores.advanced, isEmpty);
      expect(topPath(tester), AppRoutes.storeOnboardingEdit);
      await tester.tap(find.bySemanticsLabel('뒤로').last);
      await tester.pumpAndSettle();
      expect(find.text('가게 이름을 넣어 주세요.'), findsOneWidget);
    });

    testWidgets('"$label" without a region says so and opens the edit sheet', (
      tester,
    ) async {
      final stores = await _pumpPage(
        tester,
        FakeStoreRepository(store: sampleStore(regionSido: null)),
      );

      await tester.tap(find.text(label));
      await tester.pumpAndSettle();

      expect(stores.advanced, isEmpty);
      expect(topPath(tester), AppRoutes.storeOnboardingEdit);
      await tester.tap(find.bySemanticsLabel('뒤로').last);
      await tester.pumpAndSettle();
      expect(find.text('가게 지역을 골라 주세요.'), findsOneWidget);
      expect(find.text('가게 이름을 넣어 주세요.'), findsNothing);
    });
  }

  testWidgets(
    'the owner-home store page opens the recruit terms from "크리에이터 모집"',
    (tester) async {
      final stores = FakeStoreRepository(store: _published());
      await _pumpPage(tester, stores);
      routerOf(tester).push(AppRoutes.storePage);
      await tester.pumpAndSettle();

      await tester.tap(find.text('크리에이터 모집'));
      await tester.pumpAndSettle();

      // 공개된 가게는 등록 단계를 다시 올리지 않고 모집 조건 흐름(1단계)을 연다.
      expect(stores.advanced, isEmpty);
      expect(topPath(tester), AppRoutes.storeOnboardingTerms);
      expect(find.text('어떤 콘텐츠를\n부탁할까요?'), findsOneWidget);
    },
  );

  testWidgets('the owner-home store page has the same page without the step', (
    tester,
  ) async {
    final stores = FakeStoreRepository(store: _published());
    await _pumpPage(tester, stores);
    routerOf(tester).push(AppRoutes.storePage);
    await tester.pumpAndSettle();

    expect(find.byType(StorePagePreviewPage), findsOneWidget);
    expect(find.text('2 / 2'), findsNothing);
    expect(find.text('AI로 직접 제작'), findsNothing);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await _pumpPage(tester);

    expect(tester.takeException(), isNull);
    await tester.tap(find.text('고치기'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('keeps the recruit button and the cover size at 1.3x text', (
    tester,
  ) async {
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await _pumpPage(tester);

    expect(tester.takeException(), isNull);
    expect(tester.getSize(find.byType(CoraPrimaryButton)).height, 58);
    expect(tester.getSize(find.bySemanticsLabel('가게 대표 사진')).height, 256);
  });

  testWidgets('uses the canvas colors in light and dark', (tester) async {
    await _pumpPage(tester);
    final light = CoraColors.light;
    expect(_textColor(tester, '고치기'), light.onSoftAction);
    expect(_textColor(tester, '대표 메뉴'), light.textSecondary);
    expect(light.subtleAction, const Color(0xFFF2F3F5));

    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await tester.pumpAndSettle();

    final dark = CoraColors.dark;
    expect(_textColor(tester, '고치기'), dark.onSoftAction);
    expect(dark.onSoftAction, const Color(0xFFE4FFB0));
    expect(_textColor(tester, '대표 메뉴'), dark.textSecondary);
    expect(dark.subtleAction, const Color(0xFF2A2D33));
  });

  testWidgets('paints the sparkle on the auto-filled pill with the pill text '
      'color in light and dark', (tester) async {
    await _pumpPage(tester);
    Color sparkleColor() {
      final row = find
          .ancestor(
            of: find.text(StorePagePreviewPage.autoFilledChip),
            matching: find.byType(Row),
          )
          .first;
      final paint = tester.widget<CustomPaint>(
        find.descendant(of: row, matching: find.byType(CustomPaint)).first,
      );
      return (paint.painter! as StoreIconPainter).color;
    }

    expect(sparkleColor(), CoraColors.light.onPhotoChip);
    expect(
      _textColor(tester, StorePagePreviewPage.autoFilledChip),
      CoraColors.light.onPhotoChip,
    );

    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await tester.pumpAndSettle();

    // 알약 바탕이 다크에서도 밝은 흰색이라 글자와 반짝임이 어두운 색(#17181C) 그대로다(DarkM19G5).
    expect(sparkleColor(), CoraColors.dark.onPhotoChip);
    expect(
      _textColor(tester, StorePagePreviewPage.autoFilledChip),
      CoraColors.dark.onPhotoChip,
    );
    expect(CoraColors.dark.onPhotoChip, const Color(0xFF17181C));
  });
  group('naver-made store (N5)', () {
    testWidgets('shows the naver chip, the three tags and the notice only when '
        'naverFilledFields is not empty', (tester) async {
      await _pumpNaver(tester);

      expect(find.text(_naverChip), findsOneWidget);
      expect(find.text('링크에서 자동으로 만들었어요'), findsNothing);
      // 이름 옆, 업종·동네 줄 옆, 주소 라벨 옆.
      expect(_tags(), findsNWidgets(3));
      expect(find.text('네이버'), findsNWidgets(3));
      expect(find.text(_naverNotice), findsOneWidget);
    });

    testWidgets('shows the link chip and no naver marks for stores made from '
        'links', (tester) async {
      await _pumpPage(tester);

      expect(find.text('링크에서 자동으로 만들었어요'), findsOneWidget);
      expect(find.text(_naverChip), findsNothing);
      expect(_tags(), findsNothing);
      expect(find.text(_naverNotice), findsNothing);
    });

    testWidgets('puts each tag next to the field that came from naver', (
      tester,
    ) async {
      Finder tagIn(Finder parent) =>
          find.descendant(of: parent, matching: find.byType(NaverFilledTag));
      Finder richWith(String text) => find.byWidgetPredicate(
        (w) => w is RichText && w.text.toPlainText().contains(text),
      );

      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['name']),
      );
      expect(_tags(), findsOneWidget);
      expect(tagIn(richWith('한그릇 라멘')), findsOneWidget);

      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['category']),
      );
      expect(_tags(), findsOneWidget);
      expect(tagIn(richWith('라멘, 성수동2가')), findsOneWidget);

      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['region']),
      );
      expect(_tags(), findsOneWidget);
      expect(tagIn(richWith('라멘, 성수동2가')), findsOneWidget);

      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['address']),
      );
      expect(_tags(), findsOneWidget);
      expect(tagIn(_addressRow()), findsOneWidget);
    });

    testWidgets('shows the chip but no tags when only the industry came from '
        'naver', (tester) async {
      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['industry']),
      );

      expect(find.text(_naverChip), findsOneWidget);
      expect(_tags(), findsNothing);
    });

    testWidgets('shows the address row with its tag and hides it when empty', (
      tester,
    ) async {
      await _pumpNaver(tester);

      expect(_addressRow(), findsOneWidget);
      expect(
        find.descendant(
          of: _addressRow(),
          matching: find.textContaining('주소', findRichText: true),
        ),
        findsOneWidget,
      );
      expect(find.text('서울 성동구 성수이로 100'), findsOneWidget);
      // 공개 주소 줄 다음, 항목 칸 위.
      final row = tester.getRect(_addressRow());
      expect(row.top, greaterThan(tester.getBottomLeft(find.text('공유')).dy));
      expect(row.bottom, lessThan(tester.getTopLeft(find.text('대표 메뉴')).dy));

      await _pumpNaver(tester, store: naverStore(address: null));
      expect(_addressRow(), findsNothing);
      expect(find.textContaining('주소', findRichText: true), findsNothing);

      await _pumpNaver(tester, store: naverStore(address: '  '));
      expect(_addressRow(), findsNothing);
    });

    testWidgets('shows the address row without a tag once it was edited', (
      tester,
    ) async {
      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['name', 'industry']),
      );

      expect(_addressRow(), findsOneWidget);
      expect(
        find.descendant(
          of: _addressRow(),
          matching: find.byType(NaverFilledTag),
        ),
        findsNothing,
      );
    });

    testWidgets('reads the naver mark in the address row to screen readers', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await _pumpNaver(tester);
      String value() => tester.getSemantics(_addressRow()).value;

      expect(value(), '서울 성동구 성수이로 100, 네이버에서 가져옴');

      await _pumpNaver(
        tester,
        store: naverStore(naverFilledFields: const ['name']),
      );
      expect(value(), '서울 성동구 성수이로 100');
      semantics.dispose();
    });

    testWidgets('opens the address editor from the address row', (
      tester,
    ) async {
      await _pumpNaver(tester);

      await tester.tap(_addressRow());
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.storeOnboardingEdit);
      final field = tester.widget<TextField>(
        find.byKey(const ValueKey('storeEdit.address')),
      );
      expect(field.focusNode!.hasFocus, isTrue);
      expect(field.controller!.text, '서울 성동구 성수이로 100');
    });

    testWidgets('removes the naver tag after the address is edited', (
      tester,
    ) async {
      await _pumpNaver(tester);
      expect(_tags(), findsNWidgets(3));

      await tester.tap(_addressRow());
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('storeEdit.address')),
        '서울 성동구 아차산로 33',
      );
      await tester.pump();
      await tester.tap(find.text('저장'));
      await tester.pumpAndSettle();

      expect(find.byType(StorePagePreviewPage), findsOneWidget);
      expect(find.text('서울 성동구 아차산로 33'), findsOneWidget);
      // 주소 표시만 사라지고 이름·업종 표시는 남는다.
      expect(_tags(), findsNWidgets(2));
      expect(
        find.descendant(
          of: _addressRow(),
          matching: find.byType(NaverFilledTag),
        ),
        findsNothing,
      );
      // 네이버로 가져온 칸이 아직 남아 있어 알약과 안내 글도 그대로다.
      expect(find.text(_naverChip), findsOneWidget);
      expect(find.text(_naverNotice), findsOneWidget);
    });

    testWidgets('goes back to a 256 high cover without the address row after '
        'the address is cleared', (tester) async {
      await _pumpNaver(tester);
      expect(tester.getSize(find.bySemanticsLabel('가게 대표 사진')).height, 232);

      await tester.tap(_addressRow());
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('storeEdit.address')),
        '',
      );
      await tester.pump();
      await tester.tap(find.text('저장'));
      await tester.pumpAndSettle();

      expect(find.byType(StorePagePreviewPage), findsOneWidget);
      expect(_addressRow(), findsNothing);
      expect(tester.getSize(find.bySemanticsLabel('가게 대표 사진')).height, 256);
      expect(_tags(), findsNWidgets(2));
    });

    testWidgets('keeps every tag when only another field is edited', (
      tester,
    ) async {
      await _pumpNaver(tester);

      await tester.tap(find.text('영업시간'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('storeEdit.hours')),
        '10:00 – 20:00',
      );
      await tester.pump();
      await tester.tap(find.text('저장'));
      await tester.pumpAndSettle();

      expect(find.text('10:00 – 20:00'), findsOneWidget);
      expect(_tags(), findsNWidgets(3));
    });

    testWidgets('hides the chip and the notice when every naver mark is gone', (
      tester,
    ) async {
      await _pumpNaver(tester, store: naverStore(naverFilledFields: const []));

      expect(find.text(_naverChip), findsNothing);
      expect(find.text(_naverNotice), findsNothing);
      expect(_tags(), findsNothing);
      // 서버는 네이버로 찾은 가게의 지도 링크를 `네이버 지도에서 찾음` 요약과 함께 저장한다. 사장님이
      // 링크를 넣은 것이 아니므로 `링크에서 자동으로 만들었어요`가 뜨면 거짓이다.
      expect(naverStore().sourceLinks.single.summary, naverFoundSummary);
      expect(find.text('링크에서 자동으로 만들었어요'), findsNothing);
    });

    testWidgets('still shows the link chip when another link was read besides '
        'the naver map one', (tester) async {
      await _pumpNaver(
        tester,
        store: naverStore(
          naverFilledFields: const [],
          sourceLinks: const [
            SourceLink(
              kind: SourceLinkKind.naverMap,
              url: 'https://map.naver.com/p/entry/place/1',
              summary: naverFoundSummary,
            ),
            SourceLink(
              kind: SourceLinkKind.instagram,
              url: 'https://instagram.com/ramen',
              summary: '게시물 9개 찾음',
            ),
          ],
        ),
      );

      expect(find.text('링크에서 자동으로 만들었어요'), findsOneWidget);
    });

    testWidgets('shows the link chip for a link store whose naver map link was '
        'read', (tester) async {
      await _pumpNaver(
        tester,
        store: naverStore(
          naverFilledFields: const [],
          sourceLinks: const [
            SourceLink(
              kind: SourceLinkKind.naverMap,
              url: 'https://naver.me/abc',
              summary: '사진 12장, 메뉴 8개 찾음',
            ),
          ],
        ),
      );

      expect(find.text('링크에서 자동으로 만들었어요'), findsOneWidget);
    });

    testWidgets('uses a 232 high cover when the address row is shown', (
      tester,
    ) async {
      await _pumpNaver(tester);

      expect(tester.getSize(find.bySemanticsLabel('가게 대표 사진')).height, 232);
    });
  });

  group('cover photo prompt', () {
    testWidgets('shows a photo prompt when there is no cover photo and opens '
        'the photo flow', (tester) async {
      await _pumpNaver(tester);

      expect(find.text(_photoPrompt), findsOneWidget);
      await tester.tap(find.text(_photoPrompt));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.storeOnboardingEdit);
      expect(find.byType(StoreEditPage), findsOneWidget);
      expect(find.text('사진 바꾸기'), findsOneWidget);
    });

    testWidgets('shows the prompt for a link store without a photo too', (
      tester,
    ) async {
      await _pumpPage(tester);

      expect(find.text(_photoPrompt), findsOneWidget);
    });

    testWidgets('keeps the photo and shows no prompt when there is a cover '
        'photo', (tester) async {
      await _pumpNaver(
        tester,
        store: naverStore(coverPhotoUrl: 'https://example.test/cover.jpg'),
      );

      expect(find.text(_photoPrompt), findsNothing);
    });

    testWidgets('centers the prompt at 44% of the cover like the canvas', (
      tester,
    ) async {
      await _pumpNaver(tester);

      final cover = tester.getRect(find.bySemanticsLabel('가게 대표 사진'));
      final label = tester.getRect(find.text(_photoPrompt));
      // 시안: 카메라 52 + 6 + 글자 18.5 = 76.5 묶음의 가운데가 표지 위에서 44%, 글자는 묶음 맨 아래다.
      expect(label.top - cover.top, closeTo(121.8, 1));
      expect(label.center.dx, closeTo(cover.center.dx, 0.5));
    });

    // 이름이 길어 두 줄 이상이거나 글자가 크면 남은 공간이 줄어든다. 그때도 사진 자리는 알약·업종 줄·이름과
    // 겹치지 않고, 공간이 모자라면 글자를 빼고 카메라만(그것도 안 되면 통째로) 뺀다.
    final promptCases = <(double, String, String)>[
      // (글자 배율, 이름, 기대: full = 카메라와 글자, camera = 카메라만, none = 없음)
      (1.0, '한그릇 라멘', 'full'),
      (1.0, '한그릇라멘성수동본점이다', 'full'),
      (1.0, '한그릇 라멘 성수동 본점 이름이 아주 길어서 두줄이에요', 'camera'),
      (1.0, '한그릇라멘성수동본점이름이아주길어서세줄넘게이어져요오오오오', 'none'),
      (1.3, '한그릇 라멘', 'camera'),
      (1.3, '한그릇라멘성수동본점이다', 'none'),
      (1.3, '한그릇라멘성수동본점이름이아주길어서세줄넘게이어져요오오오오', 'none'),
    ];
    for (final (scale, name, shown) in promptCases) {
      testWidgets('keeps the prompt clear of the name and the line for a '
          '${name.length} letter name at text scale $scale ($shown)', (
        tester,
      ) async {
        expect(name.length, lessThanOrEqualTo(30));
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await _pumpNaver(tester, store: naverStore(name: name));
        expect(tester.takeException(), isNull);

        final cover = tester.getRect(find.bySemanticsLabel('가게 대표 사진'));
        final nameRect = tester.getRect(
          find.textContaining(name, findRichText: true),
        );
        final lineRect = tester.getRect(
          find.textContaining('라멘, 성수동2가', findRichText: true),
        );
        final chipRect = tester.getRect(find.text(_naverChip));
        final prompt = find.byKey(const ValueKey('storePage.photoPrompt'));

        expect(prompt.evaluate().isNotEmpty, shown != 'none');
        expect(find.text(_photoPrompt).evaluate().isNotEmpty, shown == 'full');
        if (shown == 'none') return;
        final rect = tester.getRect(prompt);
        expect(
          rect.overlaps(nameRect),
          isFalse,
          reason: '$rect vs name $nameRect',
        );
        expect(
          rect.overlaps(lineRect),
          isFalse,
          reason: '$rect vs line $lineRect',
        );
        expect(
          rect.overlaps(chipRect),
          isFalse,
          reason: '$rect vs chip $chipRect',
        );
        expect(rect.top, greaterThanOrEqualTo(cover.top));
        expect(rect.center.dx, closeTo(cover.center.dx, 0.5));
      });
    }

    testWidgets('is not announced as a photo while there is no cover photo', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await _pumpNaver(tester);
      bool isImage() => tester
          .getSemantics(find.bySemanticsLabel('가게 대표 사진'))
          .flagsCollection
          .isImage;

      expect(isImage(), isFalse);

      await _pumpNaver(
        tester,
        store: naverStore(coverPhotoUrl: 'https://example.test/cover.jpg'),
      );
      expect(isImage(), isTrue);
      semantics.dispose();
    });

    testWidgets('keeps the prompt readable as a button for screen readers', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await _pumpNaver(tester);

      final node = tester.getSemantics(find.bySemanticsLabel(_photoPrompt));
      expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
      semantics.dispose();
    });
  });

  group('A3 back from a resumed registration', () {
    testWidgets(
      'goes to the naver search first screen when nothing is stacked',
      (tester) async {
        await _pumpPage(tester);
        expect(topPath(tester), AppRoutes.storeOnboardingPage);

        await tester.tap(find.bySemanticsLabel('뒤로').first);
        await tester.pumpAndSettle();

        expect(topPath(tester), AppRoutes.storeOnboardingSearch);
      },
    );
  });

  group('layout and colors', () {
    for (final dark in [false, true]) {
      final mode = dark ? 'dark' : 'light';
      final colors = dark ? CoraColors.dark : CoraColors.light;

      testWidgets('lays out without overflow at text scale 1.3 ($mode)', (
        tester,
      ) async {
        tester.platformDispatcher.textScaleFactorTestValue = 1.3;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        if (dark) {
          tester.platformDispatcher.platformBrightnessTestValue =
              Brightness.dark;
          addTearDown(
            tester.platformDispatcher.clearPlatformBrightnessTestValue,
          );
        }
        await _pumpNaver(tester);
        expect(tester.takeException(), isNull);
        await _shot(tester, 'n5_${mode}_x13');
      });

      testWidgets('lays out a long name and a long address without overflow '
          '($mode)', (tester) async {
        tester.platformDispatcher.textScaleFactorTestValue = 1.3;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        if (dark) {
          tester.platformDispatcher.platformBrightnessTestValue =
              Brightness.dark;
          addTearDown(
            tester.platformDispatcher.clearPlatformBrightnessTestValue,
          );
        }
        await _pumpNaver(
          tester,
          store: naverStore(
            name: '한그릇 라멘 성수동 본점 이름이 아주 길어서 두줄이에요',
            address:
                '서울특별시 성동구 성수이로 크리에이티브 센터 지하 1층 B101호 아주 긴 도로명 주소가 두 줄을 넘어가는 경우',
          ),
        );
        expect(tester.takeException(), isNull);
        await tester.drag(
          find.byType(SingleChildScrollView).first,
          const Offset(0, -400),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await _shot(tester, 'n5_${mode}_long');
      });

      testWidgets('paints the tag, prompt and rows with the canvas colors '
          '($mode)', (tester) async {
        if (dark) {
          tester.platformDispatcher.platformBrightnessTestValue =
              Brightness.dark;
          addTearDown(
            tester.platformDispatcher.clearPlatformBrightnessTestValue,
          );
        }
        await _pumpNaver(tester);

        // 태그: 바탕 pill-sel(#E3E5E9 / #33363D), 글자 보조색.
        final tag = _tags().first;
        final decoration =
            tester
                    .widget<DecoratedBox>(
                      find
                          .descendant(
                            of: tag,
                            matching: find.byType(DecoratedBox),
                          )
                          .first,
                    )
                    .decoration
                as BoxDecoration;
        expect(
          decoration.color,
          dark ? const Color(0xFF33363D) : const Color(0xFFE3E5E9),
        );
        expect(decoration.borderRadius, BorderRadius.circular(999));
        final label = tester.widget<Text>(
          find.descendant(of: tag, matching: find.text('네이버')),
        );
        expect(label.style?.color, colors.textSecondary);
        expect(label.style?.fontSize, 10);
        expect(label.style?.fontWeight, FontWeight.w500);

        // 사진 자리: 바탕 surface, 이름은 글자색, 업종 줄은 보조색(사진이 없어서 하얀 글자가 아니다).
        expect(_textColor(tester, _photoPrompt), colors.textSecondary);
        // `Text.rich`는 바깥에 기본 글자 모양을 한 겹 더 씌우므로, 글자가 시작하는 곳의 조각이 가진 색을 본다.
        Color? spanColor(Finder finder) => tester
            .renderObject<RenderParagraph>(finder.first)
            .text
            .getSpanForPosition(const TextPosition(offset: 0))
            ?.style
            ?.color;
        Finder rich(String text) =>
            find.textContaining(text, findRichText: true);
        expect(spanColor(rich('한그릇 라멘')), colors.text);
        expect(spanColor(rich('라멘, 성수동2가')), colors.textSecondary);
        // 주소 라벨(`주소`, 뒤의 알약은 따로 그린다)은 보조색이다.
        expect(
          spanColor(
            find.descendant(
              of: _addressRow(),
              matching: find.textContaining('주소', findRichText: true),
            ),
          ),
          colors.textSecondary,
        );
        // 주소 칸 바탕은 surface, 라벨은 보조색, 값은 글자색.
        expect(_textColor(tester, '서울 성동구 성수이로 100'), colors.text);
        expect(_textColor(tester, _naverNotice), colors.textSecondary);
      });
    }

    testWidgets('lays out the tag at 10px with 7 and 1 padding', (
      tester,
    ) async {
      await _pumpNaver(tester);

      final size = tester.getSize(_tags().first);
      final text = tester.getSize(
        find.descendant(of: _tags().first, matching: find.text('네이버')),
      );
      expect(size.width, text.width + 14);
      expect(size.height, text.height + 2);
    });

    testWidgets('renders the canvas N5 for a visual check', (tester) async {
      if (Platform.environment['SHOTS'] != '1') return;
      await _pumpNaver(tester);
      await _shot(tester, 'n5_light');
      tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      await tester.pumpAndSettle();
      await _shot(tester, 'n5_dark');
    });
  });
}

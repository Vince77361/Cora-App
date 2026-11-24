import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/pages/production_guide_page.dart';
import 'package:cora/features/production/presentation/widgets/scene_editor.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_production_repository.dart';

Future<void> _pump(
  WidgetTester tester,
  FakeProductionRepository repo, {
  ThemeData? theme,
  bool smallPhoneLargeText = false,
  bool settle = true,
}) async {
  if (smallPhoneLargeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final router = GoRouter(
    initialLocation: AppRoutes.collaborationGuide(guideCollabId),
    routes: [
      GoRoute(
        path: AppRoutes.collaborationGuidePattern,
        builder: (context, state) =>
            ProductionGuidePage(collaborationId: state.pathParameters['id']!),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [productionRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  if (settle) await tester.pumpAndSettle();
}

Finder get _save => find.text('나만 보는 초안 저장');
Finder get _review => find.text('브랜드에 검토 요청');

List<String> _fieldTexts(WidgetTester tester) => [
  for (final f in tester.widgetList<TextField>(find.byType(TextField)))
    f.controller!.text,
];

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows both columns and three suggested scenes', (tester) async {
    await _pump(tester, FakeProductionRepository());

    expect(find.text('기획 가이드'), findsOneWidget);
    expect(find.text('합의 버전 2 연결 · 출근 전 30초, 오늘의 손목 루틴'), findsOneWidget);
    expect(find.text('정보는 정확하게,\n표현은 나답게.'), findsOneWidget);
    expect(find.text('브랜드가 정해요'), findsOneWidget);
    expect(find.text('내가 정해요'), findsOneWidget);
    for (final line in [
      '제품 소재와 관리 방법',
      '도입부와 이야기 흐름',
      '제품명·브랜드명 정확히',
      '촬영 장소·구도·음악',
      '광고 관계 표시',
      '평소 말투와 솔직한 후기',
      '확인 안 된 효능 표현 빼기',
      '얼굴 없이 손 중심 촬영',
    ]) {
      expect(find.text(line), findsOneWidget);
    }
    expect(find.text('장면 흐름 제안'), findsOneWidget);
    expect(_fieldTexts(tester), ['세안', '옷 고르기', '주얼리 착용']);
    for (final n in ['1', '2', '3']) {
      expect(find.text(n), findsOneWidget);
    }
    expect(find.text('장면 더하기'), findsOneWidget);
  });

  testWidgets('adds scenes up to five and hides the add button', (
    tester,
  ) async {
    await _pump(tester, FakeProductionRepository());

    await tester.ensureVisible(find.text('장면 더하기'));
    await tester.tap(find.text('장면 더하기'));
    await tester.pumpAndSettle();
    expect(find.byType(TextField), findsNWidgets(4));
    await tester.ensureVisible(find.text('장면 더하기'));
    await tester.tap(find.text('장면 더하기'));
    await tester.pumpAndSettle();

    expect(find.byType(TextField), findsNWidgets(5));
    expect(find.text('장면 더하기'), findsNothing);
    expect(find.text('5'), findsOneWidget);
  });

  testWidgets('removes a scene and keeps at least one', (tester) async {
    await _pump(tester, FakeProductionRepository());

    await tester.tap(find.bySemanticsLabel('장면 빼기').first);
    await tester.pumpAndSettle();
    expect(_fieldTexts(tester), ['옷 고르기', '주얼리 착용']);

    await tester.tap(find.bySemanticsLabel('장면 빼기').first);
    await tester.pumpAndSettle();

    expect(_fieldTexts(tester), ['주얼리 착용']);
    expect(find.bySemanticsLabel('장면 빼기'), findsNothing);
  });

  testWidgets('the remove button reacts within a 44 point touch area', (
    tester,
  ) async {
    await _pump(tester, FakeProductionRepository());

    // 보이는 `×`는 작지만 카드 오른쪽 위 모서리에서 40 안쪽(36 밖, 44 안)을 눌러도 장면이 빠진다.
    final corner = tester.getTopRight(find.byKey(SceneEditor.slotKey(0)));
    await tester.tapAt(corner + const Offset(-40, 22));
    await tester.pumpAndSettle();

    expect(_fieldTexts(tester), ['옷 고르기', '주얼리 착용']);
  });

  testWidgets('each scene name field is named for screen readers', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, FakeProductionRepository());

    for (final n in [1, 2, 3]) {
      final node = tester.getSemantics(find.byType(TextField).at(n - 1));
      expect(node.label, contains('장면 $n 이름'));
    }
    handle.dispose();
  });

  testWidgets('a scene card offers move actions for assistive technology', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, FakeProductionRepository());

    List<String> actionLabels(int index) {
      // 옮기기 동작은 장면 이름 입력 칸의 의미 노드에 합쳐진다.
      final data = tester
          .getSemantics(find.byType(TextField).at(index))
          .getSemanticsData();
      return [
        for (final id in data.customSemanticsActionIds ?? <int>[])
          CustomSemanticsAction.getAction(id)!.label!,
      ];
    }

    expect(actionLabels(0), unorderedEquals(['뒤로 옮기기']));
    expect(actionLabels(1), unorderedEquals(['앞으로 옮기기', '뒤로 옮기기']));
    expect(actionLabels(2), unorderedEquals(['앞으로 옮기기']));

    // 둘째 장면을 앞으로 옮기면 순서가 바뀐다.
    final node = tester.getSemantics(find.byType(TextField).at(1));
    final data = node.getSemanticsData();
    final earlier = data.customSemanticsActionIds!.firstWhere(
      (id) => CustomSemanticsAction.getAction(id)!.label == '앞으로 옮기기',
    );
    tester.platformDispatcher.onSemanticsActionEvent!(
      SemanticsActionEvent(
        type: SemanticsAction.customAction,
        viewId: tester.view.viewId,
        nodeId: node.id,
        arguments: earlier,
      ),
    );
    await tester.pumpAndSettle();

    expect(_fieldTexts(tester), ['옷 고르기', '세안', '주얼리 착용']);
    handle.dispose();
  });

  testWidgets('the revision confirmation is a small bottom sheet', (
    tester,
  ) async {
    await _pump(tester, FakeProductionRepository(guide: brandGuide()));

    await tester.tap(find.text('방향 수정 요청'));
    await tester.pumpAndSettle();

    final screen = tester.view.physicalSize / tester.view.devicePixelRatio;
    final sheet = tester.getSize(find.byType(BottomSheet));
    expect(sheet.height, lessThan(screen.height / 2));
    expect(tester.getBottomLeft(find.byType(BottomSheet)).dy, screen.height);
  });

  testWidgets('reorders scenes by dragging', (tester) async {
    await _pump(tester, FakeProductionRepository());

    final from = tester.getCenter(find.byKey(SceneEditor.dragKey(0)));
    final to = tester.getCenter(find.byKey(SceneEditor.slotKey(2)));
    final gesture = await tester.startGesture(from);
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 100));
    await gesture.moveTo(from + const Offset(40, 0));
    await tester.pump();
    await gesture.moveTo(to);
    await tester.pump();
    await gesture.up();
    await tester.pumpAndSettle();

    expect(_fieldTexts(tester), ['옷 고르기', '주얼리 착용', '세안']);
    // 번호는 자리를 따라간다.
    expect(find.text('1'), findsOneWidget);
  });

  testWidgets('typing a new name changes the scene that is sent', (
    tester,
  ) async {
    final repo = FakeProductionRepository();
    await _pump(tester, repo);

    await tester.enterText(find.byType(TextField).first, '아침 세안');
    await tester.tap(_save);
    await tester.pumpAndSettle();

    expect(repo.savedDrafts.single, ['아침 세안', '옷 고르기', '주얼리 착용']);
  });

  testWidgets('shows the two canvas buttons side by side', (tester) async {
    await _pump(tester, FakeProductionRepository());

    final left = tester.getRect(
      find.ancestor(of: _save, matching: find.byType(SizedBox)).first,
    );
    final right = tester.getRect(
      find.ancestor(of: _review, matching: find.byType(SizedBox)).first,
    );
    expect(left.left, lessThan(right.left));
    expect(left.height, closeTo(54, 0.5));
    expect(right.height, closeTo(54, 0.5));
    // 캔버스의 너비 비 1 : 1.3, 사이 간격 8, 좌우 16.
    expect(left.left, closeTo(16, 0.5));
    expect(right.right, closeTo(390 - 16, 0.5));
    expect(right.left - left.right, closeTo(8, 0.5));
    expect(right.width / left.width, closeTo(1.3, 0.02));
  });

  testWidgets('a private draft save keeps both buttons and says the brand '
      'cannot see it', (tester) async {
    final repo = FakeProductionRepository();
    await _pump(tester, repo);

    await tester.tap(_save);
    await tester.pumpAndSettle();

    expect(repo.savedDrafts, hasLength(1));
    expect(repo.reviewRequests, isEmpty);
    expect(find.text('나만 보는 초안으로 저장했어요. 브랜드에게는 아직 보이지 않아요.'), findsOneWidget);
    expect(_save, findsOneWidget);
    expect(_review, findsOneWidget);
    expect(find.text('검토 요청한 방향이에요'), findsNothing);
    expect(find.byType(TextField), findsNWidgets(3));
  });

  testWidgets('requesting review shows the confirmation and locks the '
      'buttons', (tester) async {
    final repo = FakeProductionRepository();
    await _pump(tester, repo);

    await tester.tap(_review);
    await tester.pumpAndSettle();

    expect(repo.reviewRequests, hasLength(1));
    expect(find.text('브랜드에 검토를 요청했어요.'), findsOneWidget);
    expect(_save, findsNothing);
    expect(_review, findsNothing);
    expect(find.text('검토 요청한 방향이에요'), findsOneWidget);
    // 더 고칠 수 없다: 입력 칸과 장면 더하기·빼기가 사라진다.
    expect(find.byType(TextField), findsNothing);
    expect(find.text('장면 더하기'), findsNothing);
    expect(find.text('세안'), findsOneWidget);
    // 꺼진 버튼은 눌러도 아무 일이 없다.
    await tester.tap(find.text('검토 요청한 방향이에요'));
    await tester.pumpAndSettle();
    expect(repo.reviewRequests, hasLength(1));
  });

  testWidgets('a guide that cannot be edited shows the single off button', (
    tester,
  ) async {
    await _pump(
      tester,
      FakeProductionRepository(guide: creatorGuide(canEdit: false)),
    );

    expect(find.text('검토 요청한 방향이에요'), findsOneWidget);
    expect(_save, findsNothing);
    expect(_review, findsNothing);
  });

  testWidgets('a blank scene name turns both buttons off', (tester) async {
    final repo = FakeProductionRepository();
    await _pump(tester, repo);

    await tester.enterText(find.byType(TextField).first, '  ');
    await tester.pumpAndSettle();
    await tester.tap(_save);
    await tester.tap(_review);
    await tester.pumpAndSettle();

    expect(repo.savedDrafts, isEmpty);
    expect(repo.reviewRequests, isEmpty);
  });

  testWidgets('a refused save shows the server text and keeps the edits', (
    tester,
  ) async {
    final repo = FakeProductionRepository()
      ..failAction = const ProductionFailure(
        conflict: true,
        message: '이미 검토를 요청한 방향이에요.',
      );
    await _pump(tester, repo);
    await tester.enterText(find.byType(TextField).first, '아침 세안');

    await tester.tap(_save);
    await tester.pumpAndSettle();

    expect(find.text('이미 검토를 요청한 방향이에요.'), findsOneWidget);
    expect(_fieldTexts(tester).first, '아침 세안');
  });

  testWidgets('the brand sees the guide read-only with the creator column '
      'title', (tester) async {
    await _pump(tester, FakeProductionRepository(guide: brandGuide()));

    expect(find.text('합의 버전 2 연결 · 출근 전 30초, 오늘의 손목 루틴'), findsOneWidget);
    expect(find.text('브랜드가 정해요'), findsOneWidget);
    expect(find.text('크리에이터가 정해요'), findsOneWidget);
    expect(find.text('내가 정해요'), findsNothing);
    expect(find.byType(TextField), findsNothing);
    for (final name in ['세안', '옷 고르기', '주얼리 착용']) {
      expect(find.text(name), findsOneWidget);
    }
    expect(find.text('장면 더하기'), findsNothing);
    expect(_save, findsNothing);
    expect(_review, findsNothing);
    expect(find.text('방향 수정 요청'), findsOneWidget);
  });

  testWidgets('the brand sees the waiting line before any review request', (
    tester,
  ) async {
    await _pump(
      tester,
      FakeProductionRepository(
        guide: brandGuide(scenes: const [], canRequestRevision: false),
      ),
    );

    expect(find.text('크리에이터가 기획 방향을 정리하고 있어요.'), findsOneWidget);
    expect(find.text('방향 수정 요청'), findsNothing);
  });

  testWidgets('the brand requests a revision after confirmation', (
    tester,
  ) async {
    final repo = FakeProductionRepository(guide: brandGuide());
    await _pump(tester, repo);

    await tester.tap(find.text('방향 수정 요청'));
    await tester.pumpAndSettle();
    expect(
      find.text('방향 수정을 요청할까요? 크리에이터가 한 번 다시 검토를 요청할 수 있어요. 의견은 대화로 전해 주세요.'),
      findsOneWidget,
    );
    expect(repo.revisionRequests, 0);

    // 취소하면 아무것도 보내지 않는다.
    await tester.tap(find.text('취소'));
    await tester.pumpAndSettle();
    expect(repo.revisionRequests, 0);
    expect(find.text('방향 수정 요청'), findsOneWidget);

    await tester.tap(find.text('방향 수정 요청'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('요청하기'));
    await tester.pumpAndSettle();

    expect(repo.revisionRequests, 1);
    expect(find.text('방향 수정을 요청했어요.'), findsOneWidget);
    expect(find.text('방향 수정 요청'), findsNothing);
  });

  testWidgets('the creator sees the revision banner and can request review '
      'again', (tester) async {
    final repo = FakeProductionRepository(
      guide: creatorGuide(revisionRequested: true),
    );
    await _pump(tester, repo);

    const banner = '브랜드가 방향 수정을 요청했어요. 대화에서 의견을 확인하고 다시 검토 요청해 주세요.';
    expect(find.text(banner), findsOneWidget);
    // 고치는 동안 나만 보는 저장도 된다.
    expect(_save, findsOneWidget);

    await tester.tap(_review);
    await tester.pumpAndSettle();

    expect(repo.reviewRequests, hasLength(1));
    expect(find.text('검토 요청한 방향이에요'), findsOneWidget);
    expect(find.text(banner), findsNothing);
  });

  testWidgets('no banner without a revision request or once review was '
      'requested again', (tester) async {
    await _pump(tester, FakeProductionRepository());
    expect(find.textContaining('방향 수정을 요청했어요'), findsNothing);

    await _pump(
      tester,
      FakeProductionRepository(
        guide: creatorGuide(canEdit: false, revisionRequested: true),
      ),
    );
    expect(find.textContaining('방향 수정을 요청했어요'), findsNothing);
  });

  testWidgets('shows the shared loading and error states', (tester) async {
    final gate = Completer<void>();
    final repo = FakeProductionRepository()..fetchGate = gate;
    await _pump(tester, repo, settle: false);
    await tester.pump();
    expect(find.byType(CoraStateView), findsOneWidget);
    expect(find.text('불러오는 중'), findsOneWidget);
    gate.complete();
    await tester.pumpAndSettle();
    expect(find.text('장면 흐름 제안'), findsOneWidget);

    final failing = FakeProductionRepository()..failFetch = true;
    await _pump(tester, failing);
    expect(find.byType(CoraStateView), findsOneWidget);
    expect(find.text('기획 가이드를 불러오지 못했어요'), findsOneWidget);
    expect(find.text('연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);

    failing.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('장면 흐름 제안'), findsOneWidget);
  });

  testWidgets('the dark theme uses the dark canvas colors', (tester) async {
    await _pump(tester, FakeProductionRepository(), theme: coraDarkTheme);

    Color fillOf(Finder inner) {
      final box = tester.widget<DecoratedBox>(
        find.ancestor(of: inner, matching: find.byType(DecoratedBox)).first,
      );
      return (box.decoration as BoxDecoration).color!;
    }

    expect(fillOf(find.text('제품 소재와 관리 방법')), const Color(0xFF1C1E22));
    expect(fillOf(_save), const Color(0xFF2A2D33));
    expect(fillOf(_review), const Color(0xFFC6FF3D));
    expect(
      tester.widget<Scaffold>(find.byType(Scaffold)).backgroundColor ??
          Theme.of(
            tester.element(find.byType(Scaffold)),
          ).scaffoldBackgroundColor,
      const Color(0xFF0F1012),
    );
  });

  testWidgets('the light theme uses the light canvas colors', (tester) async {
    await _pump(tester, FakeProductionRepository());

    Color fillOf(Finder inner) {
      final box = tester.widget<DecoratedBox>(
        find.ancestor(of: inner, matching: find.byType(DecoratedBox)).first,
      );
      return (box.decoration as BoxDecoration).color!;
    }

    expect(fillOf(find.text('제품 소재와 관리 방법')), const Color(0xFFF8F9FA));
    expect(fillOf(_save), const Color(0xFFF2F3F5));
    expect(fillOf(_review), const Color(0xFFC6FF3D));
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    final repo = FakeProductionRepository(
      guide: creatorGuide(
        scenes: const ['세안', '옷 고르기', '주얼리 착용', '출근 가방', '손목 정리'],
        revisionRequested: true,
      ),
    );
    await _pump(tester, repo, smallPhoneLargeText: true);

    expect(tester.takeException(), isNull);
    expect(find.text('장면 흐름 제안'), findsOneWidget);

    await _pump(
      tester,
      FakeProductionRepository(guide: brandGuide()),
      smallPhoneLargeText: true,
    );
    expect(tester.takeException(), isNull);
    expect(find.text('방향 수정 요청'), findsOneWidget);
  });
}

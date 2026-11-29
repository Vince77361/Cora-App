import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/demo/demo_paths.dart';
import 'package:cora/features/demo/demo_role.dart';
import 'package:cora/features/demo/demo_router.dart';
import 'package:cora/features/demo/shared/demo_collab_rules.dart';
import 'package:cora/features/demo/shared/demo_delivery.dart';
import 'package:cora/features/demo/shared/demo_discovery_profile.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// 여러 역할이 함께 쓰는 화면(11 대화, D3, F2, F3)은 역할에 맞는 상대와 값을 보여 줘야 한다.
/// 사장님에게는 브랜드의 협업이, 크리에이터가 가게에 제안할 때는 브랜드의 이름이 나오면 안 된다.
Future<void> _loadFonts() async {
  final loader = FontLoader('NotoSansKR');
  for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
    loader.addFont(rootBundle.load('assets/fonts/NotoSansKR-$w.otf'));
  }
  await loader.load();
}

void main() {
  setUpAll(_loadFonts);
  setUp(() {
    demoRole.value = null;
    // 고른 납품일도 전역 값이라 처음으로 돌린다.
    resetDemoDelivery();
    resetDemoReservation();
    resetDemoDiscoveryProfile();
    demoRedirectFallbacks.clear();
  });
  tearDown(() => demoRole.value = null);

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 800));
  }

  Future<void> open(
    WidgetTester tester,
    DemoRole role,
    String path, {
    ThemeMode mode = ThemeMode.light,
  }) async {
    tester.view.physicalSize = const Size(390, 844) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    demoRole.value = role;
    await tester.pumpWidget(
      MaterialApp.router(
        debugShowCheckedModeBanner: false,
        theme: coraLightTheme,
        darkTheme: coraDarkTheme,
        themeMode: mode,
        routerConfig: demoRouter,
      ),
    );
    demoRouter.go(path);
    await settle(tester);
  }

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await settle(tester);
  }

  String path() => demoRouter
      .routerDelegate
      .currentConfiguration
      .matches
      .last
      .matchedLocation;

  /// 브랜드 협업의 이름·돈·말이 남아 있지 않은지.
  void expectNoBrand() {
    for (final word in ['브랜드', '모아 스튜디오', '주얼리', '350,000', '300,000']) {
      expect(find.textContaining(word), findsNothing, reason: '"$word"가 남아 있다');
    }
  }

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    for (final screen in [
      DemoPaths.chat,
      DemoPaths.chatThread,
      DemoPaths.reviewSend,
      DemoPaths.proposals,
      DemoPaths.notify,
    ]) {
      testWidgets('store ${mode.name} $screen has no brand content', (
        tester,
      ) async {
        await open(tester, DemoRole.store, screen, mode: mode);
        expectNoBrand();
      });
    }
  }

  testWidgets(
    'store F3 closed tab has no brand content and D4 link is payment',
    (tester) async {
      await open(tester, DemoRole.store, DemoPaths.proposals);
      await tapText(tester, '종료 2');
      expectNoBrand();
      // "합의 완료 · 계약으로 이동"은 사장님을 결제로 보낸다.
      await tapText(tester, '합의 완료 · 계약으로 이동');
      expect(path(), DemoPaths.pay);
      expect(demoRedirectFallbacks, isEmpty);
    },
  );

  testWidgets('store D3 shows the creator as the other side', (tester) async {
    await open(tester, DemoRole.store, DemoPaths.chatThread);
    expect(find.text('하루 한 컵'), findsOneWidget);
    // 11/23 회의: 가게 오퍼 방이라 이름 아래 줄은 가게 이름이고, 머리 상자는 판본 요약과 차례다.
    expect(find.text('한그릇 라멘'), findsOneWidget);
    expect(find.textContaining('내가 응답할 차례'), findsOneWidget);
  });

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    testWidgets(
      'creator F2 to F3 has the store on the other side (${mode.name})',
      (tester) async {
        await open(tester, DemoRole.creator, DemoPaths.reviewSend, mode: mode);
        expect(find.text('한그릇 라멘'), findsOneWidget);
        expect(find.text('하루 한 컵'), findsNothing);
        expect(find.textContaining('판본 2로 고정되고'), findsOneWidget);
        // F2 하단의 [수수료]는 캔버스 원문 자리표시다.
        expect(find.textContaining('[수수료]'), findsOneWidget);
        expectNoBrand();
        await tapText(tester, '이 조건으로 보내기');
        expect(path(), DemoPaths.proposals);
        expect(find.text('한그릇 라멘'), findsOneWidget);
        expect(find.text('상대 대기'), findsOneWidget);
        expect(find.text('판본 2 · 릴스 1편 · 2일 안에 답이 와요'), findsOneWidget);
        // 가게 화면에서 온 이름(다른 크리에이터)은 크리에이터의 제안함에 없다.
        expect(find.text('민의 옷장 기록'), findsNothing);
        expect(find.text('서윤의 작은 취향'), findsNothing);
        expectNoBrand();
        expect(demoRedirectFallbacks, isEmpty);
      },
    );
  }

  testWidgets('creator F3 closed row opens the creator escrow', (tester) async {
    await open(tester, DemoRole.creator, DemoPaths.proposals);
    await tapText(tester, '종료 1');
    await tapText(tester, '합의 완료 · 계약으로 이동');
    expect(path(), DemoPaths.escrow);
    expect(demoRedirectFallbacks, isEmpty);
  });
}

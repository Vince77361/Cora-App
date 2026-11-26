import 'package:cora/features/demo/demo_app.dart';
import 'package:cora/features/demo/demo_paths.dart';
import 'package:cora/features/demo/demo_role.dart';
import 'package:cora/features/demo/demo_router.dart';
import 'package:cora/features/demo/shared/demo_collab_rules.dart';
import 'package:cora/features/demo/shared/demo_delivery.dart';
import 'package:cora/features/demo/shared/demo_discovery_profile.dart';
import 'package:cora/features/demo/shared/demo_ui.dart';
import 'package:flutter/material.dart' show Scrollable;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// 11/23 회의 (가) 합의 납품일·납품 확인이 시연 화면(F2, F6, A6, A8, A7, A9, S19)에 같은 날짜로 보이는지 확인한다.
Future<void> _loadFonts() async {
  final loader = FontLoader('NotoSansKR');
  for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
    loader.addFont(rootBundle.load('assets/fonts/NotoSansKR-$w.otf'));
  }
  await loader.load();
}

void main() {
  setUpAll(_loadFonts);
  // 역할과 고른 납품일은 전역 값이라 테스트마다 처음으로 돌린다.
  setUp(() {
    demoRole.value = null;
    demoRedirectFallbacks.clear();
    resetDemoDelivery();
    resetDemoReservation();
    resetDemoDiscoveryProfile();
  });
  tearDown(() {
    demoRole.value = null;
    resetDemoDelivery();
    resetDemoReservation();
    resetDemoDiscoveryProfile();
  });

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 800));
  }

  Future<void> open(WidgetTester tester, DemoRole? role, String path) async {
    tester.view.physicalSize = const Size(390, 844) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    demoRole.value = role;
    await tester.pumpWidget(const DemoApp());
    demoRouter.go(path);
    await settle(tester);
  }

  List<String> stack() => [
    for (final m in demoRouter.routerDelegate.currentConfiguration.matches)
      m.matchedLocation,
  ];
  String path() => stack().last;

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await settle(tester);
  }

  /// 머리 왼쪽의 뒤로 화살표.
  final backIcon = find.byWidgetPredicate(
    (w) => w is DemoSvg && w.svg.contains('M15 5l-7 7 7 7'),
  );

  const notice = '하루 한 컵님이 콘텐츠를 올렸어요. 11월 22일 15시까지 확인해 주세요.';
  const boxTitle = '올라온 콘텐츠를 확인해 주세요';
  const boxNote = '11월 22일 15시까지 확인하지 않으면 자동으로 확인돼요. 확인해야 크리에이터에게 지급돼요.';

  testWidgets('store owner opens S19 from home and confirms the delivery', (
    tester,
  ) async {
    await open(tester, DemoRole.store, DemoPaths.storeHome);
    await tapText(tester, notice);
    expect(path(), DemoPaths.storeCollab);
    expect(find.text('하루 한 컵과의 협업'), findsOneWidget);
    expect(find.text(boxTitle), findsOneWidget);
    expect(find.text(boxNote), findsOneWidget);
    // 확인 대기 중에는 제출 단계 아래가 기한 글이다.
    expect(find.text('11월 23일까지'), findsOneWidget);

    await tapText(tester, '납품 확인');

    expect(find.text(boxTitle), findsNothing);
    expect(find.text('납품을 확인했어요'), findsOneWidget);
    expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
    expect(path(), DemoPaths.storeCollab);

    demoRouter.pop();
    await settle(tester);
    expect(path(), DemoPaths.storeHome);
    expect(demoRedirectFallbacks, isEmpty);
  });

  testWidgets(
    'store owner disputes the delivery and S19 shows the team check',
    (tester) async {
      await open(tester, DemoRole.store, DemoPaths.storeCollab);
      // 보내기 전에는 확인 상자가 있다.
      expect(find.text(boxTitle), findsOneWidget);
      expect(find.text('운영팀이 확인하고 있어요'), findsNothing);
      await tapText(tester, '문제가 있어요');
      expect(find.text('협업이 잠시 멈추고 운영팀이 양쪽에 연락드려요.'), findsOneWidget);
      for (final reason in [
        '링크가 열리지 않아요',
        '약속한 콘텐츠가 아니에요',
        '게시물이 내려갔어요',
        '기타',
      ]) {
        expect(find.text(reason), findsOneWidget);
      }
      await tapText(tester, '약속한 콘텐츠가 아니에요');
      await tapText(tester, '운영팀에 알리기');
      await tester.pump(const Duration(milliseconds: 800));

      expect(find.text('운영팀에 알리기'), findsNothing, reason: '시트가 닫혀야 한다');
      expect(find.text(boxTitle), findsNothing);
      expect(find.text('운영팀이 확인하고 있어요'), findsOneWidget);
      expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
      expect(path(), DemoPaths.storeCollab);
    },
  );

  testWidgets('S19 opened by path goes back to A9', (tester) async {
    await open(tester, DemoRole.store, DemoPaths.storeCollab);
    expect(stack(), [DemoPaths.storeCollab]);
    await tester.tapAt(tester.getCenter(backIcon.first));
    await settle(tester);
    expect(path(), DemoPaths.storeHome);
    expect(demoRedirectFallbacks, isEmpty);
  });

  testWidgets('closing the dispute sheet without sending keeps the box', (
    tester,
  ) async {
    await open(tester, DemoRole.store, DemoPaths.storeCollab);
    await tapText(tester, '문제가 있어요');
    expect(find.text('운영팀에 알리기'), findsOneWidget);
    // 시트 바깥(위쪽 가림막)을 눌러 닫는다.
    await tester.tapAt(const Offset(195, 40));
    await settle(tester);

    expect(find.text('운영팀에 알리기'), findsNothing);
    expect(find.text(boxTitle), findsOneWidget);
    expect(find.text('11월 23일까지'), findsOneWidget);
    expect(find.text('운영팀이 확인하고 있어요'), findsNothing);
  });

  test('S19 is a store-only screen', () {
    expect(demoAllowedPaths(DemoRole.store), contains(DemoPaths.storeCollab));
    expect(
      demoAllowedPaths(DemoRole.creator),
      isNot(contains(DemoPaths.storeCollab)),
    );
    expect(
      demoAllowedPaths(DemoRole.brand),
      isNot(contains(DemoPaths.storeCollab)),
    );
    expect(DemoPaths.all, contains(DemoPaths.storeCollab));
    expect(DemoPaths.forCanvas('NStoreCollab.dc.html'), DemoPaths.storeCollab);
  });

  testWidgets('store F2 shows the delivery row and the date sheet changes it', (
    tester,
  ) async {
    await open(tester, DemoRole.store, DemoPaths.reviewSend);
    expect(find.text('납품일'), findsOneWidget);
    expect(find.text('11월 23일까지'), findsOneWidget);

    await tapText(tester, '11월 23일까지');
    expect(find.text('이 날짜로 정하기'), findsOneWidget);
    await tapText(tester, '결제 후 14일 안');

    expect(find.text('이 날짜로 정하기'), findsNothing);
    expect(find.text('결제 후 14일 안'), findsOneWidget);
    expect(demoDeliveryDate.value, isNull);
  });

  testWidgets('brand F2 has no delivery row', (tester) async {
    await open(tester, DemoRole.brand, DemoPaths.reviewSend);
    expect(find.text('민의 옷장 기록'), findsOneWidget);
    expect(find.text('납품일'), findsNothing);
  });

  testWidgets('creator F6 delivery date carries over to F2', (tester) async {
    await open(tester, DemoRole.creator, DemoPaths.counter);
    expect(find.text('납품일'), findsOneWidget);
    await tapText(tester, '11월 23일까지');
    await tapText(tester, '결제 후 14일 안');
    expect(find.text('결제 후 14일 안'), findsOneWidget);

    await tapText(tester, '검토하고 보내기');
    expect(path(), DemoPaths.reviewSend);
    expect(find.text('한그릇 라멘'), findsOneWidget);
    expect(find.text('결제 후 14일 안'), findsOneWidget);
  });

  testWidgets('A6 offer shows the agreed delivery line', (tester) async {
    await open(tester, DemoRole.creator, DemoPaths.offerInbox);
    expect(find.text('납품일 11월 23일까지'), findsOneWidget);
  });

  testWidgets('A8 payment shows the delivery note above the items', (
    tester,
  ) async {
    await open(tester, DemoRole.store, DemoPaths.pay);
    final line = find.text('납품일 11월 23일까지 · 지나도 콘텐츠가 없으면 전액 돌려드려요');
    expect(line, findsOneWidget);
    expect(
      tester.getTopLeft(line).dy,
      lessThan(tester.getTopLeft(find.text('콘텐츠')).dy),
    );
  });

  testWidgets('A7 shows the pending confirmation after the link is submitted', (
    tester,
  ) async {
    await open(tester, DemoRole.creator, DemoPaths.escrow);
    expect(find.text('11월 23일까지'), findsOneWidget);
    await tapText(tester, '콘텐츠 링크 제출');
    expect(find.text('사장님 확인을 기다려요 · 11월 22일 15시 자동 확인'), findsOneWidget);
    expect(find.text('11월 23일까지'), findsNothing);
  });

  testWidgets('choosing 14 days after payment in F2 hides the A8 note', (
    tester,
  ) async {
    await open(tester, DemoRole.store, DemoPaths.reviewSend);
    await tapText(tester, '11월 23일까지');
    await tapText(tester, '결제 후 14일 안');
    expect(demoDeliveryDate.value, isNull);

    demoRouter.push(DemoPaths.pay);
    await settle(tester);
    expect(path(), DemoPaths.pay);
    expect(find.textContaining('납품일'), findsNothing);
  });

  testWidgets('A6 has no delivery line when the date is empty', (tester) async {
    demoDeliveryDate.value = null;
    await open(tester, DemoRole.creator, DemoPaths.offerInbox);
    expect(find.text('식사권 2인 + 조회수 수당'), findsOneWidget);
    expect(find.textContaining('납품일'), findsNothing);
  });

  testWidgets('logging out resets the picked delivery date', (tester) async {
    await open(tester, DemoRole.creator, DemoPaths.settings);
    demoDeliveryDate.value = null;
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -600));
    await settle(tester);
    await tapText(tester, '로그아웃');
    expect(path(), DemoPaths.login);
    expect(demoRole.value, isNull);
    expect(demoDeliveryDate.value, DemoDelivery.agreedDate);
  });

  testWidgets('picking a role resets the picked delivery date', (tester) async {
    await open(tester, null, DemoPaths.role);
    demoDeliveryDate.value = null;
    await tapText(tester, '가게를 알리고 싶어요');
    await tapText(tester, '가게 링크로 시작하기');
    expect(demoRole.value, DemoRole.store);
    expect(demoDeliveryDate.value, DemoDelivery.agreedDate);
  });
}

import 'package:cora/features/chat/domain/conversation.dart' show OfferHead;
import 'package:cora/features/chat/presentation/chat_text.dart';
import 'package:cora/features/collaboration/presentation/collaboration_text.dart';
import 'package:cora/features/demo/demo_app.dart';
import 'package:cora/features/demo/demo_paths.dart';
import 'package:cora/features/demo/demo_role.dart';
import 'package:cora/features/demo/demo_router.dart';
import 'package:cora/features/demo/g2/chat_thread_page.dart';
import 'package:cora/features/demo/shared/demo_collab_rules.dart';
import 'package:cora/features/demo/shared/demo_delivery.dart';
import 'package:cora/features/demo/shared/demo_discovery_profile.dart';
import 'package:cora/features/demo/shared/demo_ui.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart'
    show ContentFormat;
import 'package:cora/features/proposals/presentation/proposal_text.dart';
import 'package:cora/features/store_browse/presentation/pages/store_detail_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_edit_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// 11/23 회의 (나) 묶음이 시연 화면에 보이는지 확인한다: 제안 단계 오퍼 방(D3, 11), "상대가 봤어요"(F3),
/// 제안 상세(12)의 납품일·면책·대화하기, F2·A8 면책, D2·A7 예약 안내와 A3 스위치.
Future<void> _loadFonts() async {
  final loader = FontLoader('NotoSansKR');
  for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
    loader.addFont(rootBundle.load('assets/fonts/NotoSansKR-$w.otf'));
  }
  await loader.load();
}

void main() {
  setUpAll(_loadFonts);
  // 역할, 고른 납품일, 예약 필수는 전역 값이라 테스트마다 처음으로 돌린다.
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
    // 같은 경로를 다른 역할로 다시 열 때 화면이 역할을 다시 읽도록 앞 화면 나무를 버린다.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(const DemoApp());
    demoRouter.go(path);
    await settle(tester);
  }

  String path() => demoRouter
      .routerDelegate
      .currentConfiguration
      .matches
      .last
      .matchedLocation;

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await settle(tester);
  }

  /// 입력줄 왼쪽 더하기 버튼.
  final plusButton = find.byWidgetPredicate(
    (w) => w is DemoSvg && w.svg.contains('M12 5v14M5 12h14'),
  );

  /// 줄이 갈리지 않게 넣은 보이지 않는 문자(낱말 잇기, 줄바꿈 없는 공백)를 걷어 낸 글.
  String plain(String text) => text
      .replaceAll(offerHeadWordJoiner, '')
      .replaceAll(offerHeadNoBreakSpace, ' ');

  /// 보이지 않는 문자를 걷어 낸 글에 [part]가 든 글 위젯.
  Finder visibleText(String part) => find.byWidgetPredicate(
    (w) => w is Text && plain(w.data ?? '').contains(part),
  );

  String headLines(OfferHead head) =>
      '${offerHeadSummary(head)}\n${offerHeadStatus(head)}';

  const storeHead = OfferHead(
    version: 2,
    format: ContentFormat.cardNews,
    pieces: 1,
    maxCashBurden: 30000,
    myTurn: true,
  );
  const creatorHead = OfferHead(
    version: 2,
    format: ContentFormat.reels,
    pieces: 1,
    maxCashBurden: 30000,
    myTurn: false,
  );
  const offerSent = '하루 한 컵님이 제안을 보냈어요.';
  // 크리에이터(민의 옷장 기록)의 한그릇 라멘 방: 가게가 만든 오퍼에 크리에이터가 판본 2를 냈다.
  const storeOfferSent = '한그릇 라멘님이 제안을 보냈어요.';
  const creatorVersion = '민의 옷장 기록님이 판본 2를 보냈어요.';

  group('D3 offer room', () {
    testWidgets(
      'store room shows the offer head, the system line and no term change',
      (tester) async {
        await open(tester, DemoRole.store, DemoPaths.chatThread);
        expect(find.text('하루 한 컵'), findsOneWidget);
        expect(find.text('한그릇 라멘'), findsOneWidget);
        expect(find.text(headLines(storeHead)), findsOneWidget);
        expect(
          plain(headLines(storeHead)),
          '판본 2 · 카드뉴스 1편 · 최대 30,000원\n내가 응답할 차례',
        );
        expect(find.text(ChatTexts.viewProposal), findsOneWidget);
        expect(find.text(offerSent), findsOneWidget);
        // 사장님은 보낼 카드도 조건 수정 제안도 없어 더하기 버튼이 없다.
        expect(plusButton, findsNothing);
        expect(find.text('조건 수정 제안'), findsNothing);
        expect(find.textContaining('조건 버전'), findsNothing);
      },
    );

    testWidgets('store view proposal opens the store 12', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.chatThread);
      await tapText(tester, ChatTexts.viewProposal);
      expect(path(), DemoPaths.agreement);
      expect(find.text('하루 한 컵의 역제안'), findsOneWidget);
      expect(demoRedirectFallbacks, isEmpty);
    });

    testWidgets('creator opens the store room from the chat list', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.chat);
      // 대화 목록 줄: 이름 옆 `제안 중` 꼬리.
      expect(find.text('한그릇 라멘  제안 중', findRichText: true), findsOneWidget);
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -500));
      await settle(tester);
      await tapText(tester, '콘텐츠 카드를 보냈어요.');
      expect(path(), DemoPaths.chatThread);
      // 이름과 그 아래 가게 이름 줄(실제 앱은 오퍼 방에서 가게 이름을 보인다).
      expect(find.text('한그릇 라멘'), findsNWidgets(2));
      expect(find.text(headLines(creatorHead)), findsOneWidget);
      expect(plain(headLines(creatorHead)), '판본 2 · 릴스 1편 · 최대 30,000원\n상대 대기');
      expect(find.text(storeOfferSent), findsOneWidget);
      expect(find.text(creatorVersion), findsOneWidget);
      expect(
        tester.getTopLeft(find.text(storeOfferSent)).dy,
        lessThan(tester.getTopLeft(find.text(creatorVersion)).dy),
      );
      expect(find.text(offerSent), findsNothing);
      expect(find.text('모아 스튜디오'), findsNothing);

      await tester.tap(plusButton);
      await settle(tester);
      expect(find.text('내 콘텐츠 카드'), findsOneWidget);
      expect(find.text('조건 수정 제안'), findsNothing);
      await tester.tap(plusButton);
      await settle(tester);

      await tapText(tester, ChatTexts.viewProposal);
      expect(path(), DemoPaths.reviewSend);
      expect(demoRedirectFallbacks, isEmpty);
    });

    testWidgets('creator content card opens the same place as view proposal', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, ChatThreadPage.offerRoomLocation);
      await tapText(tester, '이런 분위기로 찍을게요');
      expect(path(), DemoPaths.reviewSend);
      expect(demoRedirectFallbacks, isEmpty);
    });

    // 기본 방의 상대는 캔버스의 브랜드 '모아 스튜디오'였는데 소유자 결정(2026-11-29)으로 가게 '모퉁이 카페'다.
    testWidgets('creator D3 without the room query stays the default room', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.chatThread);
      expect(find.text('모퉁이 카페'), findsOneWidget);
      expect(find.text('모아 스튜디오'), findsNothing);
      expect(find.text(offerSent), findsNothing);
      expect(find.text(ChatTexts.viewProposal), findsNothing);

      await open(tester, DemoRole.creator, ChatThreadPage.offerRoomLocation);
      expect(find.text(storeOfferSent), findsOneWidget);
    });

    // 소유자 결정(2026-11-29): 데모의 브랜드 예시(모아 스튜디오)를 가게 예시로 바꿨다. 11 메시지 요청과 그 요청이
    // 여는 D3 기본 방은 같은 가게(모퉁이 카페)다.
    testWidgets('creator message request and its room show the same store', (
      tester,
    ) async {
      await open(tester, DemoRole.creator, DemoPaths.chat);
      expect(find.text('모퉁이 카페'), findsOneWidget);
      expect(find.text('카페, 성수동'), findsOneWidget);
      expect(find.text('음료권 + 3만 원'), findsOneWidget);
      await tapText(tester, '대화 열기');
      expect(path(), DemoPaths.chatThread);
      expect(find.text('모퉁이 카페'), findsOneWidget);
      expect(find.text('카페, 성수동'), findsOneWidget);
      expect(find.text('릴스 1편, 음료권 2인 + 3만 원\n판본 2 · 상대 대기'), findsOneWidget);
      expect(demoRedirectFallbacks, isEmpty);
    });

    for (final screen in [
      DemoPaths.chat,
      DemoPaths.chatThread,
      DemoPaths.creatorDiscover,
      DemoPaths.proposal,
      DemoPaths.retro,
      DemoPaths.keepList,
      DemoPaths.wallet,
    ]) {
      testWidgets('creator $screen has no brand example left', (tester) async {
        await open(tester, DemoRole.creator, screen);
        for (final word in [
          '모아 스튜디오',
          '주얼리',
          '느린 결',
          '브랜드 확인',
          '브랜드가 좋아한',
          '35만 원',
          '30만 원 + 제품',
          '아침 루틴',
        ]) {
          expect(
            find.textContaining(word),
            findsNothing,
            reason: '$screen "$word"',
          );
        }
      });
    }

    testWidgets('notify without a role shows the store version 2 line', (
      tester,
    ) async {
      await open(tester, null, DemoPaths.notify);
      expect(find.text('모퉁이 카페가 판본 2를 확인했어요.'), findsOneWidget);
      expect(find.textContaining('모아 스튜디오'), findsNothing);
    });

    testWidgets('store message request has no offer room row', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.chat);
      expect(find.textContaining('제안 중', findRichText: true), findsNothing);
    });
  });

  group('F3 seen mark', () {
    testWidgets('store F3 shows the seen mark on one waiting row', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.proposals);
      expect(visibleText(seenMark), findsOneWidget);
      expect(
        visibleText('판본 1 · 릴스 1편 · 2일 안에 답이 와요 · 상대가 봤어요'),
        findsOneWidget,
      );
      // 서윤의 작은 취향은 아직 보지 않았다.
      expect(find.text('판본 1 · 릴스 1편'), findsOneWidget);
    });

    testWidgets('creator F3 has no seen mark', (tester) async {
      await open(tester, DemoRole.creator, DemoPaths.proposals);
      expect(visibleText(seenMark), findsNothing);
    });
  });

  group('store 12 proposal detail', () {
    testWidgets('shows the delivery tile, the disclaimer and a chat button', (
      tester,
    ) async {
      await open(tester, DemoRole.store, DemoPaths.agreement);
      expect(find.text('납품일'), findsOneWidget);
      expect(find.text('11월 23일까지'), findsOneWidget);
      expect(find.text('결제 후 14일 안에서 변경', findRichText: true), findsOneWidget);
      expect(find.text(DemoCollabRules.disclaimer), findsOneWidget);
      // 사장님이 답할 차례라 보낸 쪽의 "상대가 봤어요" 줄은 없다.
      expect(visibleText(seenMark), findsNothing);

      await tapText(tester, '대화하기');
      expect(path(), DemoPaths.chatThread);
      expect(find.text(offerSent), findsOneWidget);
      expect(demoRedirectFallbacks, isEmpty);
    });

    testWidgets('chat button returns to the room it came from', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.chatThread);
      await tapText(tester, ChatTexts.viewProposal);
      await tapText(tester, '대화하기');
      final stack = [
        for (final m in demoRouter.routerDelegate.currentConfiguration.matches)
          m.matchedLocation,
      ];
      expect(stack, [DemoPaths.chatThread]);
    });
  });

  group('disclaimer', () {
    testWidgets('F2 shows it for store and creator', (tester) async {
      for (final role in [DemoRole.store, DemoRole.creator]) {
        await open(tester, role, DemoPaths.reviewSend);
        expect(
          find.text(DemoCollabRules.disclaimer),
          findsOneWidget,
          reason: role.name,
        );
      }
    });

    testWidgets('A8 shows it above the pay button', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.pay);
      final notice = find.text(DemoCollabRules.disclaimer);
      expect(notice, findsOneWidget);
      final button = find.text('결제하고 보관 맡기기');
      expect(
        tester.getBottomLeft(notice).dy,
        lessThan(tester.getTopLeft(button).dy),
      );
    });
  });

  group('reservation notice', () {
    testWidgets('D2 and A7 show it by default', (tester) async {
      await open(tester, DemoRole.creator, DemoPaths.storeView);
      expect(find.text(StoreDetailPage.reservationNotice), findsOneWidget);
      await open(tester, DemoRole.creator, DemoPaths.escrow);
      expect(
        find.text('$reservationNoticeText\n식사권은 방문 때 보여주세요'),
        findsOneWidget,
      );
    });

    testWidgets('turning it off on A3 hides it on D2 and A7', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.storePage);
      expect(find.text(StoreEditPage.reservationRequired), findsOneWidget);
      await tapText(tester, StoreEditPage.reservationRequired);
      expect(demoReservationRequired.value, isFalse);

      await open(tester, DemoRole.creator, DemoPaths.storeView);
      expect(find.text(StoreDetailPage.reservationNotice), findsNothing);
      await open(tester, DemoRole.creator, DemoPaths.escrow);
      expect(find.textContaining(reservationNoticeText), findsNothing);
      expect(find.text('식사권은 방문 때 보여주세요'), findsOneWidget);

      // 다시 켜면 돌아온다.
      await open(tester, DemoRole.store, DemoPaths.storePage);
      await tapText(tester, StoreEditPage.reservationRequired);
      await open(tester, DemoRole.creator, DemoPaths.storeView);
      expect(find.text(StoreDetailPage.reservationNotice), findsOneWidget);
    });

    testWidgets('logging out from settings resets it to on', (tester) async {
      await open(tester, DemoRole.store, DemoPaths.settings);
      demoReservationRequired.value = false;
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -600));
      await settle(tester);
      await tapText(tester, '로그아웃');
      expect(path(), DemoPaths.login);
      expect(demoRole.value, isNull);
      expect(demoReservationRequired.value, isTrue);
    });

    testWidgets('choosing a role resets it to on', (tester) async {
      demoReservationRequired.value = false;
      await open(tester, null, DemoPaths.role);
      await tapText(tester, '콘텐츠를 만들고 싶어요');
      await tapText(tester, '내 협업 원칙 정하기');
      expect(demoRole.value, DemoRole.creator);
      expect(demoReservationRequired.value, isTrue);
    });
  });
}

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/offers/domain/offer_view.dart';
import 'package:cora/features/offers/domain/received_offers_repository.dart';
import 'package:cora/features/offers/presentation/pages/received_offers_page.dart';
import 'package:cora/features/proposals/domain/proposal.dart' show EndReason;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_received_offers_repository.dart';
import 'received_offers_tabs.dart';

const _undoWindow = Duration(seconds: 5);

Future<void> _openInbox(
  WidgetTester tester, {
  required FakeReceivedOffersRepository offers,
  FakeCollaborationRepository? collaborations,
  bool smallPhoneLargeText = false,
}) async {
  await pumpCreatorApp(
    tester,
    offers: offers,
    collaborations: collaborations,
    undoWindow: _undoWindow,
    smallPhoneLargeText: smallPhoneLargeText,
  );
  await tester.tap(find.text('협업'));
  await tester.pumpAndSettle();
  expect(currentPath(tester), AppRoutes.creatorOffers);
}

/// `거절`을 누르고 이유 시트에서 [reason]을 고른다. 이유를 따지지 않는 시험은 `이유 없이 거절`로 거절한다.
Future<void> _decline(WidgetTester tester, {String reason = '이유 없이 거절'}) async {
  await tester.tap(find.text('거절'));
  await tester.pumpAndSettle();
  await tester.tap(find.text(reason));
  await tester.pumpAndSettle();
}

FakeReceivedOffersRepository _twoOffers() => FakeReceivedOffersRepository(
  newOffers: [
    receivedOffer(id: 'o1', storeName: '한그릇 라멘'),
    receivedOffer(
      id: 'o2',
      storeName: '달빛 베이커리',
      storeIntro: '갓 구운 빵 향이 나는 동네 빵집이에요.',
      bestShootingTime: null,
      receivedAt: DateTime.utc(2026, 11, 10, 3),
      terms: const OfferTerms(
        format: ContentFormat.shorts,
        reward: Reward(voucher: Voucher(name: '빵 세트', value: 30000)),
      ),
    ),
  ],
);

void main() {
  setUpAll(loadAppFonts);

  group('new offers tab', () {
    testWidgets('shows one offer card at a time in arrival order', (
      tester,
    ) async {
      await _openInbox(tester, offers: _twoOffers());

      expect(find.text('새 오퍼 2'), findsOneWidget);
      expect(find.bySemanticsLabel('진행 중'), findsOneWidget);
      // 첫 카드: 캔버스 문구 그대로.
      expect(find.text('소상공인 · 오늘 도착'), findsOneWidget);
      expect(find.text('한그릇 라멘, 성수동'), findsOneWidget);
      expect(find.text('릴스 1편을\n부탁했어요'), findsOneWidget);
      expect(find.text('식사권 2인 + 조회수 수당'), findsOneWidget);
      expect(
        find.text('1,000회당 2,000원, 최대 60,000원. 김이 오르는 첫 숟가락 장면을 원해요.'),
        findsOneWidget,
      );
      expect(find.text('#팔로워무관'), findsOneWidget);
      expect(find.text('#오후3시'), findsOneWidget);
      expect(find.text('거절'), findsOneWidget);
      expect(find.text('수락하기'), findsOneWidget);
      // 둘째 카드는 아직 보이지 않는다.
      expect(find.textContaining('달빛 베이커리'), findsNothing);
    });

    testWidgets('declines, then restores the card on undo', (tester) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await _decline(tester);

      expect(offers.declined, ['o1']);
      expect(find.text('거절했어요.'), findsOneWidget);
      expect(find.text('광고주에게는 정중한 거절 알림만 가요. 다음 오퍼를 보여드릴게요.'), findsOneWidget);
      expect(find.text('되돌리기'), findsOneWidget);
      // 방금 거절한 오퍼는 탭 숫자에서 빠진다.
      expect(find.text('새 오퍼 1'), findsOneWidget);

      await tester.tap(find.text('되돌리기'));
      await tester.pumpAndSettle();

      expect(offers.undone, ['o1']);
      expect(find.text('릴스 1편을\n부탁했어요'), findsOneWidget);
      expect(find.text('새 오퍼 2'), findsOneWidget);
      expect(find.text('거절했어요.'), findsNothing);
    });

    testWidgets('moves to the next offer when the undo window passes', (
      tester,
    ) async {
      await _openInbox(tester, offers: _twoOffers());

      await _decline(tester);
      expect(find.text('거절했어요.'), findsOneWidget);

      // 주입한 되돌리기 시간이 지나면 다음 카드가 나온다.
      await tester.pump(_undoWindow - const Duration(seconds: 1));
      expect(find.text('거절했어요.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();

      expect(find.text('거절했어요.'), findsNothing);
      expect(find.text('소상공인 · 어제 도착'), findsOneWidget);
      expect(find.text('달빛 베이커리, 성수동'), findsOneWidget);
      expect(find.text('쇼츠 1편을\n부탁했어요'), findsOneWidget);
      // 식사권만이면 제목 아래에는 식사권 이름만, 설명은 혜택 한 줄로 시작한다.
      expect(find.text('빵 세트'), findsOneWidget);
      expect(find.text('빵 세트 30,000원. 갓 구운 빵 향이 나는 동네 빵집이에요.'), findsOneWidget);
      expect(find.text('#팔로워무관'), findsOneWidget);
      expect(find.textContaining('#오후'), findsNothing);
    });

    testWidgets('moves to the next offer right away on next offer', (
      tester,
    ) async {
      await _openInbox(tester, offers: _twoOffers());

      await _decline(tester);
      await tester.tap(find.text('다음 오퍼 보기'));
      await tester.pumpAndSettle();

      expect(find.text('거절했어요.'), findsNothing);
      expect(find.text('달빛 베이커리, 성수동'), findsOneWidget);
      // 시간이 지나도 이미 걷어 낸 카드가 또 걷히지는 않는다.
      await tester.pump(_undoWindow * 2);
      expect(find.text('달빛 베이커리, 성수동'), findsOneWidget);
    });

    testWidgets('sends the version number of the card it shows', (
      tester,
    ) async {
      final offers = FakeReceivedOffersRepository(
        newOffers: [receivedOffer(id: 'o1', version: 3)],
      );
      await _openInbox(tester, offers: offers);

      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();

      expect(offers.acceptedVersions, [3]);
    });

    testWidgets('tells the server once which version the creator saw', (
      tester,
    ) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);
      expect(offers.seen, [(id: 'o1', version: 1)]);

      // 거절해 되돌리기 칸이 보이는 동안은 카드가 없다. 되돌리면 같은 판본이라 다시 알리지 않는다.
      await _decline(tester);
      await tester.tap(find.text('되돌리기'));
      await tester.pumpAndSettle();
      expect(offers.seen, [(id: 'o1', version: 1)]);

      // 다음 카드가 보이면 그 오퍼를 알린다.
      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('확인'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('새 오퍼 1'));
      await tester.pumpAndSettle();
      expect(offers.seen, [(id: 'o1', version: 1), (id: 'o2', version: 1)]);
    });

    testWidgets('keeps the card working when the seen call fails', (
      tester,
    ) async {
      final offers = FakeReceivedOffersRepository(
        newOffers: [receivedOffer(id: 'o1', version: 2)],
      )..failSeen = const ReceivedOffersFailure();
      await _openInbox(tester, offers: offers);

      expect(offers.seen, [(id: 'o1', version: 2)]);
      expect(tester.takeException(), isNull);
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsNothing);
      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();
      expect(offers.acceptedVersions, [2]);
    });

    testWidgets('shows the stale version state and reloads on its button', (
      tester,
    ) async {
      final offers =
          FakeReceivedOffersRepository(
              newOffers: [receivedOffer(id: 'o1', version: 2)],
            )
            ..staleOnAccept = 3
            ..afterStale = [
              receivedOffer(
                id: 'o1',
                version: 3,
                terms: const OfferTerms(
                  format: ContentFormat.shorts,
                  reward: Reward(fixedCash: 30000),
                ),
              ),
            ];
      await _openInbox(tester, offers: offers);

      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();

      // 카드 자리에 F8 문구가 나오고 수락은 되지 않았다.
      expect(offers.accepted, isEmpty);
      expect(find.text('이전 판본이라 수락할 수 없어요'), findsOneWidget);
      expect(
        find.text('상대가 판본 3을 보냈어요. 바뀐 조건을 확인한 뒤 수락해 주세요.'),
        findsOneWidget,
      );
      expect(find.text('릴스 1편을\n부탁했어요'), findsNothing);

      final before = offers.fetchNewCalls;
      await tester.tap(find.text('판본 3 보기'));
      await tester.pumpAndSettle();

      // 목록을 새로 읽어 그 오퍼의 새 카드를 보인다.
      expect(offers.fetchNewCalls, before + 1);
      expect(find.text('이전 판본이라 수락할 수 없어요'), findsNothing);
      expect(find.text('쇼츠 1편을\n부탁했어요'), findsOneWidget);
      expect(find.text('고정 현금 30,000원'), findsOneWidget);

      // 새 판본은 판본 번호 3으로 수락된다.
      offers.staleOnAccept = null;
      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();
      expect(offers.acceptedVersions, [3]);
    });

    testWidgets('does not show offers that wait for the store as cards', (
      tester,
    ) async {
      final offers = FakeReceivedOffersRepository(
        newOffers: [
          receivedOffer(id: 'o1', storeName: '달빛 베이커리', myTurn: false),
          receivedOffer(id: 'o2', storeName: '한그릇 라멘'),
        ],
      );
      await _openInbox(tester, offers: offers);

      expect(find.text('새 오퍼 1'), findsOneWidget);
      expect(find.text('한그릇 라멘, 성수동'), findsOneWidget);
      expect(find.textContaining('달빛 베이커리'), findsNothing);
    });

    testWidgets('accepting moves the offer to the active tab', (tester) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();

      expect(offers.accepted, ['o1']);
      // 화면이 보고 있던 판본 번호를 수락에 실어 보낸다.
      expect(offers.acceptedVersions, [1]);
      expect(find.text('수락했어요.'), findsOneWidget);
      expect(find.text('광고주가 결제하면 알려드릴게요.'), findsOneWidget);
      expect(find.text('확인'), findsOneWidget);

      await tester.tap(find.text('확인'));
      await tester.pumpAndSettle();

      // 진행 중 탭으로 간다(줄 내용은 received_offers_active_tab_test가 본다).
      expect(find.text('수락했어요.'), findsNothing);
      expect(find.text('아직 진행 중인 협업이 없어요.'), findsOneWidget);
      // 남은 새 오퍼는 하나.
      expect(find.text('새 오퍼 1'), findsOneWidget);
    });

    testWidgets('toasts a message when the offer was already handled', (
      tester,
    ) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);
      // 그사이 사장님이 첫 오퍼를 취소했다: 서버는 409를 주고 목록에서도 빠진다.
      offers
        ..conflictOnAnswer = true
        ..newOffers = [offers.newOffers[1]];

      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();

      expect(find.text('이미 처리된 오퍼예요.'), findsOneWidget);
      // 토스트로만 뜨고 카드 위 본문에는 남지 않는다.
      expect(
        find.descendant(
          of: find.byType(ReceivedOffersPage),
          matching: find.text('이미 처리된 오퍼예요.'),
        ),
        findsNothing,
      );
      // 목록을 새로 받아 다음 카드가 보인다.
      expect(find.text('달빛 베이커리, 성수동'), findsOneWidget);
      expect(find.text('새 오퍼 1'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
    });

    testWidgets('shows the agreed delivery date under the reward', (
      tester,
    ) async {
      final offers = FakeReceivedOffersRepository(
        newOffers: [
          receivedOffer(
            id: 'o1',
            terms: const OfferTerms(
              format: ContentFormat.reels,
              reward: Reward(
                voucher: Voucher(name: '식사권', value: 40000, people: 2),
              ),
            ).withDeliveryDueDate(DateTime(2026, 12, 20)),
          ),
        ],
      );
      await _openInbox(tester, offers: offers);

      expect(find.text('납품일 12월 20일까지'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('납품일 12월 20일까지')).dy,
        greaterThan(tester.getTopLeft(find.text('식사권 2인')).dy),
      );
    });

    testWidgets('leaves the delivery date line out when there is none', (
      tester,
    ) async {
      await _openInbox(tester, offers: _twoOffers());

      expect(find.textContaining('납품일'), findsNothing);
    });

    testWidgets('toasts the server message when accepting is refused', (
      tester,
    ) async {
      const message = '납품일이 너무 가까워 수락할 수 없어요. 날짜를 바꿔 다시 제안해 주세요.';
      final offers = _twoOffers()
        ..conflictOnAnswer = true
        ..conflictMessage = message;
      await _openInbox(tester, offers: offers);

      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();

      expect(find.text(message), findsOneWidget);
      expect(find.text('이미 처리된 오퍼예요.'), findsNothing);
      await tester.pump(const Duration(seconds: 4));
    });

    testWidgets('toasts a message when answering fails, every time', (
      tester,
    ) async {
      final offers = _twoOffers()..failAnswer = true;
      await _openInbox(tester, offers: offers);

      await _decline(tester);

      // 토스트로만 뜨고 카드 위 본문에는 남지 않는다.
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(ReceivedOffersPage),
          matching: find.text('처리하지 못했어요. 다시 시도해 주세요.'),
        ),
        findsNothing,
      );
      expect(find.text('릴스 1편을\n부탁했어요'), findsOneWidget);

      // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
      await tester.pump(const Duration(seconds: 4));
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsNothing);
      await _decline(tester);
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
    });

    testWidgets('shows the undo panel for an offer declined moments ago', (
      tester,
    ) async {
      // 앱을 다시 열었더니 방금 거절한 오퍼가 되돌릴 수 있는 채로 남아 있다.
      final offers = FakeReceivedOffersRepository(
        newOffers: [
          receivedOffer(
            id: 'o1',
            view: OfferView.declined,
            canUndoDecline: true,
          ),
          receivedOffer(id: 'o2', storeName: '달빛 베이커리'),
        ],
      );
      await _openInbox(tester, offers: offers);

      expect(find.text('거절했어요.'), findsOneWidget);
      await tester.pump(_undoWindow);
      await tester.pumpAndSettle();
      expect(find.text('달빛 베이커리, 성수동'), findsOneWidget);
    });
  });

  group('decline reason sheet', () {
    testWidgets('opens the decline reason sheet when tapping 거절', (
      tester,
    ) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await tester.tap(find.text('거절'));
      await tester.pumpAndSettle();

      expect(find.text('오퍼를 거절할까요?'), findsOneWidget);
      expect(find.text('이유는 선택이에요. 광고주에게는 보이지 않아요.'), findsOneWidget);
      expect(find.text('일정이 맞지 않아요'), findsOneWidget);
      expect(find.text('조건이 맞지 않아요'), findsOneWidget);
      expect(find.text('다른 분과 진행해요'), findsOneWidget);
      expect(find.text('이유 없이 거절'), findsOneWidget);
      // 제안 종료 시트의 문구는 보이지 않는다(거절은 되돌릴 수 있다).
      expect(find.text('이유 없이 종료'), findsNothing);
      expect(find.textContaining('되돌릴 수 없어요'), findsNothing);
      // 시트를 연 것만으로는 거절하지 않는다.
      expect(offers.declined, isEmpty);
    });

    testWidgets('declines with the chosen reason', (tester) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await _decline(tester, reason: '일정이 맞지 않아요');

      expect(offers.declined, ['o1']);
      expect(offers.declinedReasons, [EndReason.schedule]);
      expect(find.text('오퍼를 거절할까요?'), findsNothing);
      expect(find.text('거절했어요.'), findsOneWidget);
    });

    testWidgets('declines with noReason from 이유 없이 거절', (tester) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await _decline(tester);

      expect(offers.declined, ['o1']);
      expect(offers.declinedReasons, [EndReason.noReason]);
    });

    testWidgets('does not decline when the sheet is dismissed', (tester) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await tester.tap(find.text('거절'));
      await tester.pumpAndSettle();
      // 시트 밖(화면 맨 위)을 눌러 닫는다.
      await tester.tapAt(const Offset(10, 10));
      await tester.pumpAndSettle();

      expect(find.text('오퍼를 거절할까요?'), findsNothing);
      expect(offers.declined, isEmpty);
      expect(find.text('거절했어요.'), findsNothing);
      expect(find.text('릴스 1편을\n부탁했어요'), findsOneWidget);
      expect(find.text('새 오퍼 2'), findsOneWidget);
    });

    testWidgets('keeps the 30-second undo after declining', (tester) async {
      final offers = _twoOffers();
      await _openInbox(tester, offers: offers);

      await _decline(tester, reason: '조건이 맞지 않아요');
      expect(find.text('거절했어요.'), findsOneWidget);
      expect(find.text('광고주에게는 정중한 거절 알림만 가요. 다음 오퍼를 보여드릴게요.'), findsOneWidget);

      // 되돌리기 시간(시험에서는 짧게 주입) 안에는 되돌릴 수 있다.
      await tester.pump(_undoWindow - const Duration(seconds: 1));
      await tester.tap(find.text('되돌리기'));
      await tester.pumpAndSettle();

      expect(offers.declinedReasons, [EndReason.terms]);
      expect(offers.undone, ['o1']);
      expect(find.text('릴스 1편을\n부탁했어요'), findsOneWidget);
    });
  });

  group('empty and failed states', () {
    testWidgets('received offers shows the shared empty state on each tab', (
      tester,
    ) async {
      await _openInbox(tester, offers: FakeReceivedOffersRepository());

      expect(find.text('새 오퍼 0'), findsOneWidget);
      // 두 문장이면 첫 문장이 제목, 둘째가 설명이다.
      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('새 오퍼가 없어요.'), findsOneWidget);
      expect(find.text('가게에 지원하면 오퍼가 도착해요.'), findsOneWidget);

      await tapActiveTab(tester);
      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('아직 진행 중인 협업이 없어요.'), findsOneWidget);
    });

    testWidgets('shows an error with retry when loading fails', (tester) async {
      final offers = FakeReceivedOffersRepository()..failFetch = true;
      await _openInbox(tester, offers: offers);
      expect(find.text('받은 오퍼를 불러오지 못했어요.'), findsOneWidget);

      offers.failFetch = false;
      await tester.tap(find.text('다시 시도'));
      await tester.pumpAndSettle();
      expect(find.text('새 오퍼 0'), findsOneWidget);
    });

    testWidgets('does not overflow at 1.3x text scale', (tester) async {
      await _openInbox(tester, offers: _twoOffers(), smallPhoneLargeText: true);
      expect(tester.takeException(), isNull);

      // 거절 이유 시트도 넘치지 않는다.
      await tester.tap(find.text('거절'));
      await tester.pumpAndSettle();
      expect(find.text('오퍼를 거절할까요?'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('이유 없이 거절'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('되돌리기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('수락하기'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('확인'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('arrival label follows the clock', (tester) async {
    // 3일 전에 도착한 오퍼.
    final clock = FakeClock()..current = DateTime.utc(2026, 11, 13, 12);
    final offers = FakeReceivedOffersRepository(
      newOffers: [receivedOffer(receivedAt: DateTime.utc(2026, 11, 10, 3))],
    );
    await pumpCreatorApp(tester, offers: offers, clock: clock);
    await tester.tap(find.text('협업'));
    await tester.pumpAndSettle();
    expect(find.text('소상공인 · 3일 전 도착'), findsOneWidget);
  });

  group('summary box', () {
    testWidgets('shows the received offer count equal to the new offers tab', (
      tester,
    ) async {
      await _openInbox(tester, offers: _twoOffers());

      expect(find.text('새 오퍼 2'), findsOneWidget);
      expect(find.bySemanticsLabel('받은 오퍼 2'), findsOneWidget);
    });

    testWidgets('shows the summary box on both tabs', (tester) async {
      final collaborations = FakeCollaborationRepository(
        active: [
          collaboration(
            stage: CollaborationStage.counting,
            now: StepKey.settle,
            currentViews: 1234,
            countingEndsAt: DateTime.utc(2026, 11, 18, 12),
          ),
        ],
      );
      await _openInbox(
        tester,
        offers: _twoOffers(),
        collaborations: collaborations,
      );

      for (final label in ['받은 오퍼 2', '진행 중 1', '올린 게시물 조회수 1,234']) {
        expect(find.bySemanticsLabel(label), findsOneWidget);
      }

      await tapActiveTab(tester);
      for (final label in ['받은 오퍼 2', '진행 중 1', '올린 게시물 조회수 1,234']) {
        expect(find.bySemanticsLabel(label), findsOneWidget);
      }
      expect(find.text('집계 중 · 7일 남음 · 조회수 1,234회'), findsOneWidget);
    });
  });
}

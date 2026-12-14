import 'dart:convert';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/offers/data/api_received_offers_repository.dart';
import 'package:cora/features/offers/domain/offer_kind.dart';
import 'package:cora/features/offers/presentation/received_offers_text.dart';
import 'package:cora/features/proposals/domain/proposal.dart' show EndReason;
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../../support/fake_http_client.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_received_offers_repository.dart';

/// 입찰 조건(설계 4.2 `buildBidTerms`): 고정 현금 0, 1,000회당 단가에 입찰 금액(5만 원)이 상한이다.
const _bidTerms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(
    voucher: Voucher(name: '식사권', value: 40000, people: 2),
    viewPay: ViewPay(ratePerThousand: 2000, cap: 50000),
  ),
);

Future<FakeReceivedOffersRepository> _openBid(
  WidgetTester tester, {
  required FakeClock clock,
  required DateTime respondDueAt,
}) async {
  final offers = FakeReceivedOffersRepository(
    newOffers: [
      receivedOffer(
        id: 'o1',
        kind: OfferKind.bid,
        respondDueAt: respondDueAt,
        terms: _bidTerms,
      ),
    ],
  );
  await pumpCreatorApp(tester, offers: offers, clock: clock);
  await tester.tap(find.text('협업'));
  await tester.pumpAndSettle();
  expect(currentPath(tester), AppRoutes.creatorOffers);
  return offers;
}

void main() {
  setUpAll(loadAppFonts);

  group('bidBadge', () {
    final now = DateTime.utc(2026, 11, 11, 12);
    String badge(Duration left) => bidBadge(now.add(left), now);

    test('rounds the days left up', () {
      expect(badge(const Duration(days: 2)), '빠른 입찰 · 2일 안에 답해 주세요');
      expect(
        badge(const Duration(days: 1, minutes: 1)),
        '빠른 입찰 · 2일 안에 답해 주세요',
      );
      expect(badge(const Duration(days: 1)), '빠른 입찰 · 1일 안에 답해 주세요');
    });

    test('says today when less than a day is left or the due has passed', () {
      expect(badge(const Duration(hours: 20)), '빠른 입찰 · 오늘 안에 답해 주세요');
      expect(badge(Duration.zero), '빠른 입찰 · 오늘 안에 답해 주세요');
      expect(badge(const Duration(hours: -3)), '빠른 입찰 · 오늘 안에 답해 주세요');
    });
  });

  testWidgets('shows the quick bid badge on a bid card', (tester) async {
    final clock = FakeClock();
    await _openBid(
      tester,
      clock: clock,
      respondDueAt: clock.now().add(const Duration(days: 1, hours: 20)),
    );

    expect(find.text('빠른 입찰 · 2일 안에 답해 주세요'), findsOneWidget);
    // 입찰 카드는 보통 오퍼의 표지 대신 입찰 표지를 단다.
    expect(find.textContaining('소상공인'), findsNothing);
    expect(find.text('수락하기'), findsOneWidget);
    expect(find.text('거절'), findsOneWidget);
  });

  testWidgets('says today on a bid card due within a day', (tester) async {
    final clock = FakeClock();
    await _openBid(
      tester,
      clock: clock,
      respondDueAt: clock.now().add(const Duration(hours: 5)),
    );

    expect(find.text('빠른 입찰 · 오늘 안에 답해 주세요'), findsOneWidget);
  });

  testWidgets('keeps the small business badge on a standard card', (
    tester,
  ) async {
    await pumpCreatorApp(
      tester,
      offers: FakeReceivedOffersRepository(newOffers: [receivedOffer()]),
    );
    await tester.tap(find.text('협업'));
    await tester.pumpAndSettle();

    expect(find.text('소상공인 · 오늘 도착'), findsOneWidget);
    expect(find.textContaining('빠른 입찰'), findsNothing);
  });

  testWidgets('shows the bid amount as the cap in the reward line', (
    tester,
  ) async {
    final clock = FakeClock();
    await _openBid(
      tester,
      clock: clock,
      respondDueAt: clock.now().add(const Duration(days: 2)),
    );

    expect(find.text('식사권 2인 + 조회수 수당'), findsOneWidget);
    expect(
      find.text('1,000회당 2,000원, 최대 50,000원. 김이 오르는 첫 숟가락 장면을 원해요.'),
      findsOneWidget,
    );
  });

  testWidgets('declines a bid with the same optional reason sheet', (
    tester,
  ) async {
    final clock = FakeClock();
    final offers = await _openBid(
      tester,
      clock: clock,
      respondDueAt: clock.now().add(const Duration(days: 2)),
    );

    await tester.tap(find.text('거절'));
    await tester.pumpAndSettle();
    // 11/30의 이유 시트 그대로: 이유는 선택이고 광고주에게 보이지 않는다.
    expect(find.text('오퍼를 거절할까요?'), findsOneWidget);
    expect(find.text('이유는 선택이에요. 광고주에게는 보이지 않아요.'), findsOneWidget);
    expect(find.text('이유 없이 거절'), findsOneWidget);

    await tester.tap(find.text('일정이 맞지 않아요'));
    await tester.pumpAndSettle();

    expect(offers.declined, ['o1']);
    expect(offers.declinedReasons, [EndReason.schedule]);
    expect(find.text('거절했어요.'), findsOneWidget);
  });

  test('reads the kind and answer due of a received offer', () async {
    api.OfferTermsModel terms() => api.OfferTermsModel(
      countUnit: api.CountUnit.VIEW,
      fixedCash: 0,
      format: api.ContentFormat.REELS,
      maxCashBurden: 50000,
      perViewCap: 50000,
      pieces: 1,
      settlementMethod: api.SettlementMethod.PER_VIEW,
      usageRights: api.UsageRights.STORE_REPOST_3M,
      viewRatePerThousand: 2000,
      voucherName: null,
      voucherPeople: null,
      voucherValue: null,
    );
    final due = DateTime.utc(2026, 12, 3, 9);
    api.ReceivedOfferModel offer(String id, api.OfferKind kind) =>
        api.ReceivedOfferModel(
          bestShootingTime: null,
          canUndoDecline: false,
          collaborationId: null,
          deliveryDueDate: null,
          id: id,
          kind: kind,
          myTurn: true,
          needsInstagram: false,
          requiredConnection: null,
          receivedAt: DateTime.utc(2026, 12, 1, 9),
          respondDueAt: due,
          store: api.StoreSummaryModel(
            category: null,
            coverPhotoUrl: null,
            defaultTerms: terms(),
            id: 's1',
            industry: api.IndustryCategory.FOOD_CAFE,
            name: '한그릇 라멘',
            neighborhood: '성수동',
            regionSido: '서울특별시',
            regionSigungu: '성동구',
          ),
          storeIntro: null,
          terms: terms(),
          version: 1,
          view: api.OfferView.WAITING,
        );
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        offer('o1', api.OfferKind.BID).toJson(),
        offer('o2', api.OfferKind.STANDARD).toJson(),
      ]);

    final rows = await ApiReceivedOffersRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    ).fetchNew();

    expect(rows[0].kind, OfferKind.bid);
    expect(rows[0].respondDueAt, due);
    expect(rows[1].kind, OfferKind.standard);
  });
}

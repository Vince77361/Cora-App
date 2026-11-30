import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/bidding/domain/bid_result.dart';
import 'package:cora/features/offers/domain/offer_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'bid_harness.dart';
import 'fake_bid_repository.dart';

/// 캔버스 B7의 세 줄: 서윤 10만 원 수락(결제 전), 민 5만 원 대기(남은 1.2일), 하루 한 컵 3만 원 거절.
FakeBidRepository _canvas() => FakeBidRepository()
  ..results = bidResults(
    counts: const BidResultCounts(accepted: 1, waiting: 1, declined: 1),
    bids: [
      bidResult(
        'c1',
        name: '서윤의 작은 취향',
        amount: 100000,
        view: OfferView.accepted,
        collaborationId: 'k1',
      ),
      bidResult(
        'c2',
        respondDueAt: bidResultsNow.add(const Duration(hours: 29)),
      ),
      bidResult('c3', name: '하루 한 컵', amount: 30000, view: OfferView.declined),
    ],
  );

/// [text]를 감싼 가장 가까운 상자 모양.
BoxDecoration _boxOf(WidgetTester tester, String text) {
  final box = tester.widget<DecoratedBox>(
    find
        .ancestor(of: find.text(text), matching: find.byType(DecoratedBox))
        .first,
  );
  return box.decoration as BoxDecoration;
}

TextStyle _styleOf(WidgetTester tester, String text) =>
    tester.widget<Text>(find.text(text)).style!;

/// 한 문단 안의 글자 조각(예산 상자의 `180,000원`, `/ 500,000원 사용`). 없으면 실패한다.
TextSpan _spanOf(WidgetTester tester, String text) {
  for (final w in tester.widgetList<Text>(find.byType(Text))) {
    TextSpan? hit;
    w.textSpan?.visitChildren((s) {
      if (s is TextSpan && s.text == text) {
        hit = s;
        return false;
      }
      return true;
    });
    if (hit != null) return hit!;
  }
  fail('no text span "$text"');
}

/// 숫자 칸(`수락 1`)의 글자 묶음.
TextSpan _countSpan(WidgetTester tester, String text) =>
    tester
            .widget<Text>(
              find.byWidgetPredicate(
                (w) => w is Text && w.textSpan?.toPlainText() == text,
              ),
            )
            .textSpan!
        as TextSpan;

void main() {
  testWidgets('results show budget, counts, lines and actions', (tester) async {
    await pumpBidResults(tester, _canvas());

    expect(find.text('입찰 결과'), findsOneWidget);
    expect(find.text('이번 주 입찰 예산'), findsOneWidget);
    expect(_spanOf(tester, '180,000원'), isNotNull);
    expect(_spanOf(tester, '/ 500,000원 사용'), isNotNull);
    expect(find.text('수락 1', findRichText: true), findsOneWidget);
    expect(find.text('대기 1', findRichText: true), findsOneWidget);
    expect(find.text('거절 1', findRichText: true), findsOneWidget);

    expect(find.text('서윤의 작은 취향'), findsOneWidget);
    expect(find.text('10만 원 입찰, 수락했어요'), findsOneWidget);
    expect(find.text('결제하기'), findsOneWidget);
    expect(find.text('민의 옷장 기록'), findsOneWidget);
    expect(find.text('5만 원 입찰, 2일 안에 답이 와요'), findsOneWidget);
    expect(find.text('대기'), findsOneWidget);
    expect(find.text('하루 한 컵'), findsOneWidget);
    expect(find.text('3만 원 입찰, 거절했어요'), findsOneWidget);
    expect(find.text('다시 입찰'), findsOneWidget);
    expect(find.text('계속 입찰하기'), findsOneWidget);

    // 줄은 서버가 준 순서(최근 순) 그대로다.
    final top = tester.getTopLeft(find.text('서윤의 작은 취향')).dy;
    final middle = tester.getTopLeft(find.text('민의 옷장 기록')).dy;
    final bottom = tester.getTopLeft(find.text('하루 한 컵')).dy;
    expect(top < middle && middle < bottom, isTrue);
  });

  testWidgets('matches the light canvas colors', (tester) async {
    await pumpBidResults(tester, _canvas());

    // 예산 상자 #F8F9FA, 쓴 금액 32/900 #17181C, 숫자 칸의 수 #17181C·이름 #5C6068.
    expect(_boxOf(tester, '이번 주 입찰 예산').color, const Color(0xFFF8F9FA));
    final used = _spanOf(tester, '180,000원').style!;
    expect(used.color, const Color(0xFF17181C));
    expect(used.fontSize, 32);
    expect(used.fontWeight, FontWeight.w900);
    expect(
      _spanOf(tester, '/ 500,000원 사용').style!.color,
      const Color(0xFF5C6068),
    );
    final count = _countSpan(tester, '수락 1');
    expect(count.style!.color, const Color(0xFF17181C));
    expect(
      (count.children!.first as TextSpan).style!.color,
      const Color(0xFF5C6068),
    );

    // 수락 줄 문장만 진한 글자, 나머지는 #5C6068. 줄 바탕 #F8F9FA.
    expect(_styleOf(tester, '10만 원 입찰, 수락했어요').color, const Color(0xFF17181C));
    expect(
      _styleOf(tester, '5만 원 입찰, 2일 안에 답이 와요').color,
      const Color(0xFF5C6068),
    );
    expect(_styleOf(tester, '대기').color, const Color(0xFF5C6068));

    // `결제하기`는 흰 알약에 그림자, `다시 입찰`은 흰 알약에 그림자 없음.
    final pay = _boxOf(tester, '결제하기');
    expect(pay.color, const Color(0xFFFFFFFF));
    expect(pay.boxShadow!.single.color, const Color(0x1A17181C));
    final rebid = _boxOf(tester, '다시 입찰');
    expect(rebid.color, const Color(0xFFFFFFFF));
    expect(rebid.boxShadow, anyOf(isNull, isEmpty));

    // 캔버스 자리: 머리 56 아래 8에 좌우 16 예산 상자(모서리 28), 줄은 모서리 24·사진 52, 알약 높이 40,
    // 아래 단추는 높이 58로 바닥에서 32 위.
    Rect rectOf(String text) => tester.getRect(
      find
          .ancestor(of: find.text(text), matching: find.byType(DecoratedBox))
          .first,
    );
    final section = rectOf('이번 주 입찰 예산');
    expect(section.left, 16);
    expect(section.top, 64);
    expect(section.width, 358);
    expect(
      _boxOf(tester, '이번 주 입찰 예산').borderRadius,
      BorderRadius.circular(28),
    );
    expect(_boxOf(tester, '서윤의 작은 취향').borderRadius, BorderRadius.circular(24));
    expect(rectOf('결제하기').height, 40);
    final more = rectOf('계속 입찰하기');
    expect(more.height, 58);
    expect(more.bottom, 844 - 32);
    expect(more.left, 16);

    // 아래 단추는 라임에 #1F2A00 700.
    expect(_boxOf(tester, '계속 입찰하기').color, const Color(0xFFC6FF3D));
    final moreText = _styleOf(tester, '계속 입찰하기');
    expect(moreText.color, const Color(0xFF1F2A00));
    expect(moreText.fontWeight, FontWeight.w700);
  });

  testWidgets('matches the dark canvas colors', (tester) async {
    await pumpBidResults(tester, _canvas(), theme: coraDarkTheme);

    // 다크의 예산 상자는 화면 바탕(#0F1012)과 같고, 쓴 금액은 라임, 숫자 칸의 수는 #FFFFFF다.
    expect(_boxOf(tester, '이번 주 입찰 예산').color, const Color(0xFF0F1012));
    expect(_spanOf(tester, '180,000원').style!.color, const Color(0xFFC6FF3D));
    expect(
      _spanOf(tester, '/ 500,000원 사용').style!.color,
      const Color(0xFFA0A4AD),
    );
    final count = _countSpan(tester, '대기 1');
    expect(count.style!.color, const Color(0xFFFFFFFF));
    expect(
      (count.children!.first as TextSpan).style!.color,
      const Color(0xFFA0A4AD),
    );

    expect(_boxOf(tester, '서윤의 작은 취향').color, const Color(0xFF1C1E22));
    expect(_styleOf(tester, '10만 원 입찰, 수락했어요').color, const Color(0xFFF2F3F5));
    expect(_styleOf(tester, '3만 원 입찰, 거절했어요').color, const Color(0xFFA0A4AD));

    // `결제하기`는 #F2F3F5에 그림자 없음, `다시 입찰`은 다크에서도 #FFFFFF.
    final pay = _boxOf(tester, '결제하기');
    expect(pay.color, const Color(0xFFF2F3F5));
    expect(pay.boxShadow?.every((s) => s.color.a == 0) ?? true, isTrue);
    expect(_styleOf(tester, '결제하기').color, const Color(0xFF17181C));
    expect(_boxOf(tester, '다시 입찰').color, const Color(0xFFFFFFFF));

    // 아래 단추는 #F2F3F5에 #17181C 500.
    expect(_boxOf(tester, '계속 입찰하기').color, const Color(0xFFF2F3F5));
    final more = _styleOf(tester, '계속 입찰하기');
    expect(more.color, const Color(0xFF17181C));
    expect(more.fontWeight, FontWeight.w500);
  });

  testWidgets('pay opens the payment page of that collaboration', (
    tester,
  ) async {
    final repo = _canvas();
    final h = await pumpBidResults(tester, repo);

    await tester.tap(find.text('결제하기'));
    await tester.pumpAndSettle();
    expect(h.opened, [AppRoutes.storePay('k1')]);

    // 결제하고 돌아오면 결과를 다시 읽어 `결제했어요`와 `진행 보기`로 바뀐다.
    repo.results = bidResults(
      counts: const BidResultCounts(accepted: 1, waiting: 0, declined: 0),
      bids: [
        bidResult(
          'c1',
          name: '서윤의 작은 취향',
          amount: 100000,
          view: OfferView.accepted,
          paid: true,
          collaborationId: 'k1',
        ),
      ],
    );
    h.router.pop();
    await tester.pumpAndSettle();
    expect(find.text('10만 원 입찰, 결제했어요'), findsOneWidget);

    await tester.tap(find.text('진행 보기'));
    await tester.pumpAndSettle();
    expect(h.opened.last, AppRoutes.storeCollaboration('k1'));
  });

  testWidgets('rebid opens the deck with that creator first', (tester) async {
    final h = await pumpBidResults(tester, _canvas());

    await tester.tap(find.text('다시 입찰'));
    await tester.pumpAndSettle();
    expect(h.opened, ['/store/bids?first=c3']);
  });

  testWidgets('shows the proposed lines for expired and cancelled bids', (
    tester,
  ) async {
    final repo = FakeBidRepository()
      ..results = bidResults(
        bids: [
          bidResult(
            'c4',
            name: '하루 한 컵',
            amount: 30000,
            view: OfferView.expired,
          ),
          bidResult('c5', view: OfferView.cancelled),
        ],
      );
    final h = await pumpBidResults(tester, repo);

    expect(find.text('3만 원 입찰, 답이 없어 만료됐어요'), findsOneWidget);
    expect(find.text('5만 원 입찰, 취소했어요'), findsOneWidget);
    // 만료는 다시 입찰할 수 있고, 취소는 동작이 없다.
    expect(find.text('다시 입찰'), findsOneWidget);
    expect(find.text('결제하기'), findsNothing);
    expect(find.text('대기'), findsNothing);

    await tester.tap(find.text('다시 입찰'));
    await tester.pumpAndSettle();
    expect(h.opened, ['/store/bids?first=c4']);
  });

  testWidgets('shows the empty message when nothing was sent this week', (
    tester,
  ) async {
    final repo = FakeBidRepository()..results = bidResults(used: 0);
    await pumpBidResults(tester, repo);

    expect(find.text('이번 주에 보낸 입찰이 없어요.'), findsOneWidget);
    expect(_spanOf(tester, '0원'), isNotNull);
    expect(find.text('수락 0', findRichText: true), findsOneWidget);
    expect(find.text('계속 입찰하기'), findsOneWidget);
  });

  testWidgets('keep bidding returns to the deck it came from', (tester) async {
    final h = await pumpBidResults(
      tester,
      _canvas(),
      initial: AppRoutes.storeProposals,
    );
    h.router.push(AppRoutes.storeBidResults);
    await tester.pumpAndSettle();
    expect(find.text('입찰 결과'), findsOneWidget);

    await tester.tap(find.text('계속 입찰하기'));
    await tester.pumpAndSettle();
    expect(find.text('입찰 결과'), findsNothing);
    expect(find.text('opened ${AppRoutes.storeProposals}'), findsOneWidget);
  });

  testWidgets('keep bidding opens the deck when nothing is below', (
    tester,
  ) async {
    final h = await pumpBidResults(tester, _canvas());

    await tester.tap(find.text('계속 입찰하기'));
    await tester.pumpAndSettle();
    expect(h.opened, [AppRoutes.storeBids]);
  });

  testWidgets('retries after the results fail to load', (tester) async {
    final repo = _canvas()..failResults = true;
    await pumpBidResults(tester, repo);

    expect(find.text('입찰 결과를 불러오지 못했어요.'), findsOneWidget);
    expect(find.text('계속 입찰하기'), findsNothing);

    repo.failResults = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('10만 원 입찰, 수락했어요'), findsOneWidget);
    expect(repo.fetchResultsCalls, 2);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    final repo = FakeBidRepository()
      ..results = bidResults(
        budget: 10000000,
        used: 9990000,
        counts: const BidResultCounts(accepted: 12, waiting: 34, declined: 56),
        bids: [
          for (final (i, view) in OfferView.values.indexed)
            bidResult(
              'c$i',
              name: '아주 긴 이름을 가진 크리에이터의 작은 취향 기록 $i',
              amount: 100000,
              view: view,
              collaborationId: view == OfferView.accepted ? 'k$i' : null,
            ),
          bidResult(
            'c9',
            name: '결제까지 끝난 아주 긴 이름의 크리에이터',
            amount: 100000,
            view: OfferView.accepted,
            paid: true,
            collaborationId: 'k9',
          ),
        ],
      );
    await pumpBidResults(tester, repo, smallPhoneLargeText: true);
    expect(tester.takeException(), isNull);

    await tester.drag(find.byType(Scrollable).first, const Offset(0, -2000));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('계속 입찰하기'), findsOneWidget);
  });
}

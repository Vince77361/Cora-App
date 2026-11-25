import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/features/negotiation/domain/brand_usage_rights.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/offer_terms/domain/proposal_draft.dart';
import 'package:cora/features/offer_terms/presentation/offer_terms_text.dart';
import 'package:cora/features/offer_terms/presentation/widgets/delivery_date_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../../support/load_app_fonts.dart';
import 'proposal_harness.dart';

const _newOffer = NewOfferTarget(creatorId: 'c1', creatorName: '하루 한 컵');

const _terms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(voucher: Voucher(name: '식사권', value: 40000, people: 2)),
);

/// 한국 시간으로 2026-11-26 01:00(UTC로는 아직 11-25 16:00). 오늘이 한국 날짜로 센 11월 26일이어야
/// 허용 범위가 11월 30일부터 2027년 1월 25일까지가 된다.
FakeClock _clockPastKstMidnight() =>
    FakeClock()..current = DateTime.utc(2026, 11, 25, 16);

void main() {
  setUpAll(loadAppFonts);

  testWidgets(
    'shows fourteen days after payment when no delivery date is chosen',
    (tester) async {
      await pumpProposal(
        tester,
        start: ProposalStart.review,
        target: _newOffer,
      );

      expect(find.text('납품일'), findsOneWidget);
      expect(find.text('결제 후 14일 안'), findsOneWidget);
    },
  );

  testWidgets(
    'a new offer does not inherit the delivery date of the last collaboration',
    (tester) async {
      await pumpProposal(
        tester,
        start: ProposalStart.review,
        target: NewOfferTarget(
          creatorId: 'c1',
          creatorName: '하루 한 컵',
          start: _terms.withDeliveryDueDate(DateTime(2026, 12, 20)),
        ),
      );

      expect(find.text('납품일'), findsOneWidget);
      // 새 오퍼는 지난 협업의 날짜를 이어받지 않는다(이미 지난 날짜일 수 있다).
      expect(find.text('결제 후 14일 안'), findsOneWidget);
      expect(find.text('12월 20일까지'), findsNothing);
    },
  );

  testWidgets('a reply starts from the previous version delivery date', (
    tester,
  ) async {
    await pumpProposal(
      tester,
      start: ProposalStart.review,
      target: ReplyTarget(
        offerId: 'o1',
        counterpartName: '하루 한 컵',
        nextVersion: 3,
        start: _terms.withDeliveryDueDate(DateTime(2026, 12, 20)),
      ),
    );

    expect(find.text('12월 20일까지'), findsOneWidget);
    expect(find.text('결제 후 14일 안'), findsNothing);
  });

  testWidgets(
    'lets the sender pick a delivery date only inside the allowed range',
    (tester) async {
      final recorder = SendRecorder();
      await pumpProposal(
        tester,
        start: ProposalStart.review,
        target: _newOffer,
        recorder: recorder,
        clock: _clockPastKstMidnight(),
      );

      await tester.tap(find.text('결제 후 14일 안'));
      await tester.pumpAndSettle();
      // 앱 로캘이 한국어라 달력 머리와 요일이 한국어다.
      expect(find.text('2026년 11월'), findsOneWidget);
      expect(find.text('일'), findsWidgets);
      expect(find.text('November 2026'), findsNothing);

      // 오늘+3일(11월 29일)은 너무 가깝다: 눌러도 골라지지 않고, 첫날(오늘+4일 = 11월 30일)이 남는다.
      await tester.tap(find.text('29'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('이 날짜로 정하기'));
      await tester.pumpAndSettle();
      expect(find.text('11월 30일까지'), findsOneWidget);

      // 마지막 날은 오늘+60일(2027년 1월 25일)이다.
      await tester.tap(find.text('11월 30일까지'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('다음 달'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('다음 달'));
      await tester.pumpAndSettle();
      expect(find.text('2027년 1월'), findsOneWidget);
      await tester.tap(find.text('26'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('이 날짜로 정하기'));
      await tester.pumpAndSettle();
      // 범위 밖을 눌러도 정해진 날이 그대로다.
      expect(find.text('11월 30일까지'), findsOneWidget);

      await tester.tap(find.text('11월 30일까지'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('다음 달'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('다음 달'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('25'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('이 날짜로 정하기'));
      await tester.pumpAndSettle();
      expect(find.text('1월 25일까지'), findsOneWidget);

      await tester.tap(find.text('이 조건으로 보내기'));
      await tester.pumpAndSettle();
      expect(recorder.sent.single.deliveryDueDate, DateTime(2027, 1, 25));
    },
  );

  testWidgets(
    'marks today in the calendar with the text color, not the accent',
    (tester) async {
      await pumpProposal(
        tester,
        start: ProposalStart.review,
        target: _newOffer,
        clock: _clockPastKstMidnight(),
      );
      await tester.tap(find.text('결제 후 14일 안'));
      await tester.pumpAndSettle();

      final context = tester.element(find.byType(CalendarDatePicker));
      final theme = Theme.of(context).datePickerTheme;
      // 라이트에서 라임 테두리는 흰 바탕에 거의 안 보인다.
      expect(theme.todayBorder?.color, context.colors.text);
      expect(theme.todayForegroundColor?.resolve({}), context.colors.text);
    },
  );

  testWidgets('goes back to fourteen days after payment from a chosen date', (
    tester,
  ) async {
    final recorder = SendRecorder();
    await pumpProposal(
      tester,
      start: ProposalStart.review,
      target: ReplyTarget(
        offerId: 'o1',
        counterpartName: '하루 한 컵',
        nextVersion: 3,
        start: _terms.withDeliveryDueDate(DateTime(2026, 12, 20)),
      ),
      recorder: recorder,
      clock: _clockPastKstMidnight(),
    );

    await tester.tap(find.text('12월 20일까지'));
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(
        of: find.byType(DeliveryDateSheet),
        matching: find.text('결제 후 14일 안'),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('결제 후 14일 안'), findsOneWidget);
    await tester.tap(find.text('이 조건으로 보내기'));
    await tester.pumpAndSettle();
    expect(recorder.sent.single.deliveryDueDate, isNull);
  });

  testWidgets(
    'a carried date that became too close restarts at the first allowed day',
    (tester) async {
      await pumpProposal(
        tester,
        start: ProposalStart.review,
        target: ReplyTarget(
          offerId: 'o1',
          counterpartName: '하루 한 컵',
          nextVersion: 3,
          start: _terms.withDeliveryDueDate(DateTime(2026, 11, 28)),
        ),
        clock: _clockPastKstMidnight(),
      );

      await tester.tap(find.text('11월 28일까지'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('이 날짜로 정하기'));
      await tester.pumpAndSettle();

      // 앞 판본의 날짜는 이제 범위 밖이라, 고를 수 있는 첫날로 다시 정해진다.
      expect(find.text('11월 30일까지'), findsOneWidget);
    },
  );

  testWidgets('keeps the sheet usable at a large text size', (tester) async {
    await pumpProposal(
      tester,
      start: ProposalStart.review,
      target: _newOffer,
      clock: _clockPastKstMidnight(),
      textScale: 1.3,
    );

    await tester.tap(find.text('결제 후 14일 안'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('이 날짜로 정하기'), findsOneWidget);
  });

  testWidgets('a recruit has no delivery date line', (tester) async {
    await pumpProposal(tester, start: ProposalStart.review);
    expect(find.text('납품일'), findsNothing);
  });

  testWidgets('a brand proposal has no delivery date line', (tester) async {
    // 브랜드 제안의 보내기 길은 납품일을 서버에 보내지 않아서, 고르게 두면 값이 조용히 사라진다.
    await pumpProposal(
      tester,
      start: ProposalStart.review,
      target: const BrandProposalTarget(
        recipientName: '서윤의 작은 취향',
        recruitLine: '모아 스튜디오 · 나만의 아침 루틴 속 작은 포인트',
        format: ContentFormat.reels,
        usageRights: BrandUsageRights.repostOnly,
        startFee: 300000,
        startProductProvided: true,
      ),
    );
    expect(find.text('모집'), findsOneWidget);
    expect(find.text('납품일'), findsNothing);
    expect(find.text('결제 후 14일 안'), findsNothing);
  });

  test('labels an empty date as fourteen days after payment', () {
    expect(deliveryDateLabel(null), '결제 후 14일 안');
    expect(deliveryDateLabel(DateTime(2026, 12, 20)), '12월 20일까지');
    expect(deliveryDateLabel(DateTime(2027, 1, 5)), '1월 5일까지');
  });
}

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/collaboration/presentation/pages/collaboration_page.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/view_report/domain/view_report.dart';
import 'package:flutter/material.dart' hide StepState;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart' show routerOf;
import '../store_browse/creator_app_harness.dart';
import 'collaboration_harness.dart';
import 'fake_collaboration_repository.dart';

const _voucher = Voucher(name: '식사권', value: 40000, people: 2);
const _fixedAndViewPay = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(
    voucher: _voucher,
    fixedCash: 30000,
    viewPay: ViewPay(ratePerThousand: 2000, cap: 60000),
  ),
);

const _id = 'c0ffee11-aaaa-bbbb-cccc-000000000001';

FakeCollaborationRepository _repo(Collaboration c) =>
    FakeCollaborationRepository(active: [c]);

Collaboration _counting() => collaboration(
  stage: CollaborationStage.counting,
  now: StepKey.settle,
  submittedUrl: 'https://www.instagram.com/reel/abc',
  earnedSoFar: 43200,
  currentViews: 4320,
  countingEndsAt: DateTime.utc(2026, 11, 18, 12),
);

const _blogClickTerms = OfferTerms(
  format: ContentFormat.blog,
  reward: Reward(
    voucher: _voucher,
    viewPay: ViewPay(ratePerThousand: 200, cap: 60000),
  ),
);
const _trackingUrl = 'https://api.cora.test/t/AbC123xyz';

Collaboration _blogCounting({
  String? trackingUrl = _trackingUrl,
  ViewReportStatus? viewReportStatus,
}) => collaboration(
  terms: _blogClickTerms,
  stage: CollaborationStage.counting,
  now: StepKey.settle,
  submittedUrl: 'https://blog.naver.com/min_daily/223000000001',
  earnedSoFar: 4800,
  currentViews: 24,
  countingEndsAt: DateTime.utc(2026, 11, 18, 12),
  trackingUrl: trackingUrl,
  viewReportStatus: viewReportStatus,
);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('A7 writes the last step with the cap, not the escrow', (
    tester,
  ) async {
    // 고정 현금 30,000원 + 조회수 수당 상한 60,000원이면 보관액은 90,000원이지만 마지막 단계는 상한이다.
    final c = collaboration(terms: _fixedAndViewPay, escrowAmount: 90000);
    await pumpCollaboration(tester, repo: _repo(c));

    expect(find.text('90,000원'), findsOneWidget);
    expect(find.text('+ 식사권 40,000원 · 2인 (방문 때 사용)'), findsOneWidget);
    expect(find.text('7일간 조회수 집계 후 지급'), findsOneWidget);
    expect(find.text('최대 6만 원'), findsOneWidget);
    expect(find.text('최대 9만 원'), findsNothing);
  });

  testWidgets('A7 has no cap line when there is no view pay', (tester) async {
    final c = collaboration(
      terms: const OfferTerms(
        format: ContentFormat.reels,
        reward: Reward(voucher: _voucher, fixedCash: 30000),
      ),
      escrowAmount: 30000,
    );
    await pumpCollaboration(tester, repo: _repo(c));

    expect(find.text('30,000원'), findsOneWidget);
    expect(find.text('7일간 조회수 집계 후 지급'), findsOneWidget);
    expect(find.textContaining('최대'), findsNothing);
  });

  testWidgets('A7 shows the maximum cash burden before the store pays', (
    tester,
  ) async {
    final c = collaboration(
      terms: _fixedAndViewPay,
      stage: CollaborationStage.awaitingPayment,
      now: StepKey.paid,
    );
    await pumpCollaboration(tester, repo: _repo(c));

    expect(find.text('결제를 기다리고 있어요'), findsWidgets);
    expect(find.text('90,000원'), findsOneWidget);
  });

  testWidgets('shows the held amount and the visit step as current', (
    tester,
  ) async {
    await pumpCollaboration(tester, repo: _repo(collaboration()));

    expect(topPath(tester), AppRoutes.creatorCollaboration(_id));
    expect(find.text('한그릇 라멘 협업'), findsOneWidget);
    expect(find.text('Cora가 안전하게 보관 중'), findsOneWidget);
    expect(find.text('100,000원'), findsOneWidget);
    expect(find.text('+ 2인 식사권 40,000원 (방문 때 사용)'), findsOneWidget);
    expect(find.text('링크를 제출하면 집계가 시작돼요.'), findsOneWidget);
    for (final text in [
      '오퍼 수락',
      '11월 10일',
      '가게 결제 완료',
      'Cora가 금액을 보관해요',
      '방문하고 촬영하기',
      '식사권은 방문 때 보여주세요',
      '콘텐츠 올리고 링크 제출',
      '11월 23일까지',
      '7일간 조회수 집계 후 지급',
      '최대 10만 원',
    ]) {
      expect(find.text(text), findsOneWidget, reason: text);
    }
    // 끝난 단계는 ✓, 지금과 남은 단계는 번호.
    expect(find.text('✓'), findsNWidgets(2));
    expect(find.text('3'), findsOneWidget);
    expect(find.text('문의하기'), findsOneWidget);
    expect(find.text('콘텐츠 링크 제출'), findsOneWidget);
    // 보관 중이 아닌 협업 그만두기 메뉴는 canCancel일 때만.
    expect(find.bySemanticsLabel('더보기'), findsNothing);
  });

  testWidgets('shows earned amount and views while counting', (tester) async {
    await pumpCollaboration(
      tester,
      repo: _repo(_counting()),
      clock: FakeClock(), // 2026-11-11 12:00 UTC, 집계 끝까지 7일
    );

    expect(find.text('지금 받을 금액'), findsOneWidget);
    expect(find.text('43,200원'), findsOneWidget);
    expect(find.text('조회수'), findsOneWidget);
    expect(find.text('4,320회'), findsOneWidget);
    expect(find.text('집계 중이에요 · 7일 남음'), findsOneWidget);
    expect(find.text('콘텐츠 링크 제출'), findsNothing);
    expect(find.text('링크를 제출하면 집계가 시작돼요.'), findsNothing);
  });

  testWidgets('asks for a payout account when settled without one', (
    tester,
  ) async {
    final c = collaboration(
      stage: CollaborationStage.settled,
      steps: [
        for (final key in StepKey.values)
          CollaborationStep(key: key, state: StepState.done),
      ],
      payoutStatus: PayoutStatus.needsAccount,
      settlement: const CollaborationSettlement(
        finalViews: 4320,
        payoutAmount: 43200,
        refundAmount: 56800,
      ),
    );
    await pumpCollaboration(tester, repo: _repo(c));

    expect(find.text('지급받을 계좌 등록하기'), findsOneWidget);

    await tester.tap(find.text('지급받을 계좌 등록하기'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorPayoutAccount);
    expect(find.text('지급받을 계좌를\n알려 주세요'), findsOneWidget);
  });

  testWidgets('shows the payout date or the paid amount when settled', (
    tester,
  ) async {
    CollaborationSettlement settlement() => const CollaborationSettlement(
      finalViews: 4320,
      payoutAmount: 43200,
      refundAmount: 56800,
    );
    List<CollaborationStep> done() => [
      for (final key in StepKey.values)
        CollaborationStep(key: key, state: StepState.done),
    ];

    await pumpCollaboration(
      tester,
      repo: _repo(
        collaboration(
          stage: CollaborationStage.settled,
          steps: done(),
          payoutStatus: PayoutStatus.pending,
          payoutScheduledFor: DateTime.utc(2026, 11, 18, 1),
          settlement: settlement(),
        ),
      ),
    );
    expect(find.text('지급 예정 · 11월 18일'), findsOneWidget);

    await pumpCollaboration(
      tester,
      repo: _repo(
        collaboration(
          stage: CollaborationStage.settled,
          steps: done(),
          payoutStatus: PayoutStatus.done,
          settlement: settlement(),
        ),
      ),
    );
    expect(find.text('43,200원이 지급됐어요'), findsOneWidget);
  });

  testWidgets('shows the voucher in large type', (tester) async {
    await pumpCollaboration(tester, repo: _repo(collaboration()));

    await tester.tap(find.text('식사권 보여주기'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorVoucher(_id));
    expect(find.text('한그릇 라멘'), findsOneWidget);
    expect(find.text('2인 식사권'), findsOneWidget);
    expect(find.text('협업 번호 c0ffee11'), findsOneWidget);
    final voucherName = tester.widget<Text>(find.text('2인 식사권'));
    expect(voucherName.style!.fontSize, greaterThanOrEqualTo(32));
  });

  testWidgets(
    'the voucher screen of a brand collaboration shows the error state, not a '
    'redirect',
    (tester) async {
      final brand = collaboration(id: _id, kind: CollaborationKind.other);
      await pumpCollaboration(tester, repo: _repo(brand), open: false);
      routerOf(tester).push(AppRoutes.creatorVoucher(_id));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.creatorVoucher(_id));
      expect(find.text('협업을 불러오지 못했어요.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('does not show the voucher button without a voucher', (
    tester,
  ) async {
    final c = collaboration(
      terms: const OfferTerms(
        format: ContentFormat.reels,
        reward: Reward(viewPay: ViewPay(ratePerThousand: 2000, cap: 100000)),
      ),
    );
    await pumpCollaboration(tester, repo: _repo(c));

    expect(find.text('식사권 보여주기'), findsNothing);
    expect(find.textContaining('식사권'), findsNothing);
  });

  testWidgets('shows the voucher name large for a voucher-only collaboration', (
    tester,
  ) async {
    final c = collaboration(
      escrowAmount: 0,
      terms: const OfferTerms(
        format: ContentFormat.shorts,
        reward: Reward(voucher: Voucher(name: '빵 세트', value: 30000)),
      ),
    );
    await pumpCollaboration(tester, repo: _repo(c));

    expect(find.text('빵 세트'), findsOneWidget);
    expect(find.text('0원'), findsNothing);
    expect(find.text('링크를 제출하면 집계가 시작돼요.'), findsNothing);
  });

  testWidgets('cancels after confirmation', (tester) async {
    final repo = _repo(collaboration(canCancel: true));
    await pumpCollaboration(tester, repo: repo);

    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('협업 그만두기'));
    await tester.pumpAndSettle();

    expect(find.text('협업을 그만둘까요? 가게에 결제 금액을 모두 돌려드려요.'), findsOneWidget);
    expect(repo.cancelled, isEmpty);

    await tester.tap(find.text('계속하기'));
    await tester.pumpAndSettle();
    expect(repo.cancelled, isEmpty);
    expect(topPath(tester), AppRoutes.creatorCollaboration(_id));

    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('협업 그만두기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('그만두기'));
    await tester.pumpAndSettle();

    expect(repo.cancelled, [_id]);
    expect(topPath(tester), isNot(AppRoutes.creatorCollaboration(_id)));
  });

  testWidgets('toasts the server message when cancelling fails, every time', (
    tester,
  ) async {
    final repo = _repo(collaboration(canCancel: true))
      ..failAction = const CollaborationFailure(
        conflict: true,
        message: '지금은 협업을 그만둘 수 없어요.',
      );
    await pumpCollaboration(tester, repo: repo);

    Future<void> cancel() async {
      await tester.tap(find.bySemanticsLabel('더보기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('협업 그만두기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('그만두기'));
      await tester.pumpAndSettle();
    }

    await cancel();

    // 토스트로만 뜨고 아래 단추 위 본문에는 남지 않는다.
    expect(find.text('지금은 협업을 그만둘 수 없어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(CollaborationPage),
        matching: find.text('지금은 협업을 그만둘 수 없어요.'),
      ),
      findsNothing,
    );
    expect(topPath(tester), AppRoutes.creatorCollaboration(_id));

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('지금은 협업을 그만둘 수 없어요.'), findsNothing);
    await cancel();
    expect(find.text('지금은 협업을 그만둘 수 없어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('accepts an owner cancel request from the banner', (
    tester,
  ) async {
    final repo = _repo(
      collaboration(
        cancelRequest: CancelRequest(
          id: 'req-1',
          expiresAt: DateTime.utc(2026, 11, 14),
          requestedByMe: false,
        ),
      ),
    );
    await pumpCollaboration(tester, repo: repo);

    expect(find.text('한그릇 라멘이 협업 취소를 요청했어요.'), findsOneWidget);
    await tester.tap(find.text('동의하기'));
    await tester.pumpAndSettle();

    expect(repo.acceptedCancels, [(id: _id, requestId: 'req-1')]);
  });

  testWidgets('opens the mail composer with the operator address', (
    tester,
  ) async {
    final mail = FakeMailLauncher();
    await pumpCollaboration(tester, repo: _repo(collaboration()), mail: mail);

    await tester.tap(find.text('문의하기'));
    await tester.pumpAndSettle();

    expect(mail.composed.single.subject, '[Cora] 협업 c0ffee11 문의');
    // 테스트 설정에는 운영자 주소가 없어 받는 사람이 비어 있다.
    expect(mail.composed.single.to, isNull);
  });

  testWidgets('toasts when no mail app can be opened, every time', (
    tester,
  ) async {
    final mail = FakeMailLauncher()..opens = false;
    await pumpCollaboration(tester, repo: _repo(collaboration()), mail: mail);

    await tester.tap(find.text('문의하기'));
    await tester.pumpAndSettle();

    expect(find.text('메일 앱을 열지 못했어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(CollaborationPage),
        matching: find.text('메일 앱을 열지 못했어요.'),
      ),
      findsNothing,
    );

    await tester.pump(const Duration(seconds: 4));
    expect(find.text('메일 앱을 열지 못했어요.'), findsNothing);
    await tester.tap(find.text('문의하기'));
    await tester.pumpAndSettle();
    expect(find.text('메일 앱을 열지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('shows an error with retry when loading fails', (tester) async {
    final repo = _repo(collaboration())..failFetch = true;
    await pumpCollaboration(tester, repo: repo);

    expect(find.text('협업을 불러오지 못했어요.'), findsOneWidget);
    repo.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('한그릇 라멘 협업'), findsOneWidget);
  });

  testWidgets('uses the dark tokens for the step dots and the box', (
    tester,
  ) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await pumpCollaboration(tester, repo: _repo(collaboration()));

    Finder box(Color color) => find.byWidgetPredicate(
      (w) =>
          w is DecoratedBox &&
          w.decoration is BoxDecoration &&
          (w.decoration as BoxDecoration).color == color,
    );
    // 다크 캔버스: 끝난 단계와 지금 단계의 점은 밝은 회색, 남은 단계는 surface.
    expect(box(CoraColors.dark.stepDotDone), findsNWidgets(3));
    expect(box(CoraColors.dark.surface), findsAtLeastNWidgets(3));
    final check = tester.widget<Text>(find.text('✓').first);
    expect(check.style!.color, CoraColors.dark.onStepDotDone);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await pumpCollaboration(
      tester,
      repo: _repo(collaboration(canCancel: true)),
      smallPhoneLargeText: true,
    );

    expect(tester.takeException(), isNull);
    expect(find.text('콘텐츠 링크 제출'), findsOneWidget);
  });

  testWidgets('does not say the money is held before the store has paid', (
    tester,
  ) async {
    // 서버는 결제 전 보관액(escrowAmount)을 0으로 준다.
    final awaiting = collaboration(
      stage: CollaborationStage.awaitingPayment,
      now: StepKey.paid,
    );
    expect(awaiting.escrowAmount, 0);
    await pumpCollaboration(tester, repo: _repo(awaiting));

    expect(find.text('Cora가 안전하게 보관 중'), findsNothing);
    // 상자 머리와 아래 꺼진 버튼이 같은 문구라 둘이다.
    expect(find.text('결제를 기다리고 있어요'), findsNWidgets(2));
    expect(find.text('100,000원'), findsOneWidget);
    expect(find.text('+ 2인 식사권 40,000원 (방문 때 사용)'), findsOneWidget);
    expect(find.text('링크를 제출하면 집계가 시작돼요.'), findsOneWidget);
    // 마지막 단계의 상한은 조건에서 읽는다.
    expect(find.text('최대 10만 원'), findsOneWidget);
    // 결제 전이라 제출 버튼은 없다(꺼진 `결제를 기다리고 있어요`뿐).
    expect(find.text('콘텐츠 링크 제출'), findsNothing);
  });

  testWidgets(
    'shows the cap without a voucher line for per-view only before payment',
    (tester) async {
      final awaiting = collaboration(
        stage: CollaborationStage.awaitingPayment,
        now: StepKey.paid,
        terms: const OfferTerms(
          format: ContentFormat.reels,
          reward: Reward(viewPay: ViewPay(ratePerThousand: 2000, cap: 100000)),
        ),
      );
      await pumpCollaboration(tester, repo: _repo(awaiting));

      expect(find.text('Cora가 안전하게 보관 중'), findsNothing);
      expect(find.text('결제를 기다리고 있어요'), findsNWidgets(2));
      expect(find.text('100,000원'), findsOneWidget);
      expect(find.textContaining('식사권'), findsNothing);
      expect(find.text('최대 10만 원'), findsOneWidget);
    },
  );

  testWidgets('does not overflow at 1.3x text scale while counting', (
    tester,
  ) async {
    await pumpCollaboration(
      tester,
      repo: _repo(_counting()),
      clock: FakeClock(),
      smallPhoneLargeText: true,
    );

    expect(tester.takeException(), isNull);
    expect(find.text('집계 중이에요 · 7일 남음'), findsOneWidget);
  });

  testWidgets(
    'does not overflow at 1.3x text scale when settled without an account',
    (tester) async {
      final settled = collaboration(
        stage: CollaborationStage.settled,
        steps: [
          for (final key in StepKey.values)
            CollaborationStep(key: key, state: StepState.done),
        ],
        payoutStatus: PayoutStatus.needsAccount,
        settlement: const CollaborationSettlement(
          finalViews: 4320,
          payoutAmount: 43200,
          refundAmount: 56800,
        ),
      );
      await pumpCollaboration(
        tester,
        repo: _repo(settled),
        smallPhoneLargeText: true,
      );

      expect(tester.takeException(), isNull);
      expect(find.text('지급받을 계좌 등록하기'), findsOneWidget);
    },
  );

  group('delivery confirmation', () {
    Collaboration voucherOnlyCounting({
      Delivery? delivery,
      CollaborationStage stage = CollaborationStage.counting,
    }) => collaboration(
      stage: stage,
      now: StepKey.settle,
      terms: const OfferTerms(
        format: ContentFormat.reels,
        reward: Reward(voucher: _voucher),
      ),
      submittedUrl: 'https://www.instagram.com/reel/abc',
      delivery: delivery,
    );

    testWidgets('waits for the owner under the submit step', (tester) async {
      await pumpCollaboration(
        tester,
        repo: _repo(voucherOnlyCounting(delivery: delivery())),
      );

      expect(find.text('광고주 확인을 기다려요 · 12월 3일 09시 자동 확인'), findsOneWidget);
      // 아래 큰 단추도 집계가 아니라 확인을 기다린다고 말한다.
      expect(find.text('광고주 확인을 기다려요'), findsOneWidget);
      expect(find.text('집계를 확인하고 있어요'), findsNothing);
    });

    testWidgets('says who confirmed under the submit step', (tester) async {
      final byOwner = collaboration(
        stage: CollaborationStage.settled,
        steps: [
          for (final key in StepKey.values)
            CollaborationStep(key: key, state: StepState.done),
        ],
        submittedUrl: 'https://www.instagram.com/reel/abc',
        delivery: delivery(
          status: DeliveryStatus.confirmed,
          confirmedAt: DateTime.utc(2026, 12, 1, 3),
          confirmedBy: DeliveryConfirmedBy.commissioner,
        ),
      );
      await pumpCollaboration(tester, repo: _repo(byOwner));
      expect(find.text('광고주가 확인했어요'), findsOneWidget);
    });

    testWidgets('says the team is checking for a delivery dispute', (
      tester,
    ) async {
      final disputed = voucherOnlyCounting(
        stage: CollaborationStage.halted,
        delivery: delivery(status: DeliveryStatus.disputed),
      );
      await pumpCollaboration(tester, repo: _repo(disputed));

      // 단계 아래 글과 아래 큰 단추가 같은 말을 한다.
      expect(find.text('운영팀이 확인하고 있어요'), findsNWidgets(2));
      expect(find.text('집계를 확인하고 있어요'), findsNothing);
    });

    testWidgets(
      'says the same checking line under the step and on the button for a pending delivery halted for another reason',
      (tester) async {
        final halted = voucherOnlyCounting(
          stage: CollaborationStage.halted,
          delivery: delivery(),
        );
        await pumpCollaboration(tester, repo: _repo(halted));

        // 단계 아래 글과 아래 큰 단추가 같은 말이고, 사장님을 기다린다는 말은 없다.
        expect(find.text('집계를 확인하고 있어요'), findsNWidgets(2));
        expect(find.textContaining('자동 확인'), findsNothing);
        expect(find.text('광고주 확인을 기다려요'), findsNothing);
      },
    );

    testWidgets('keeps checking the count for a halt that is not a dispute', (
      tester,
    ) async {
      final halted = voucherOnlyCounting(stage: CollaborationStage.halted);
      await pumpCollaboration(tester, repo: _repo(halted));

      expect(find.text('집계를 확인하고 있어요'), findsOneWidget);
      expect(find.text('운영팀이 확인하고 있어요'), findsNothing);
    });

    testWidgets('keeps five steps in the progress bar', (tester) async {
      await pumpCollaboration(
        tester,
        repo: _repo(voucherOnlyCounting(delivery: delivery())),
      );

      for (final title in [
        '오퍼 수락',
        '가게 결제 완료',
        '방문하고 촬영하기',
        '콘텐츠 올리고 링크 제출',
        '7일간 조회수 집계 후 지급',
      ]) {
        expect(find.text(title), findsOneWidget, reason: title);
      }
      expect(find.text('✓'), findsNWidgets(4));
      expect(find.text('5'), findsOneWidget);
      expect(find.text('6'), findsNothing);
    });
  });

  group('tracking link card', () {
    testWidgets('A7 shows the tracking link with a copy button for a blog', (
      tester,
    ) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            copied = (call.arguments as Map)['text'] as String?;
          }
          return null;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );
      await pumpCollaboration(tester, repo: _repo(_blogCounting()));

      expect(find.text('추적 링크'), findsOneWidget);
      expect(find.text(_trackingUrl), findsOneWidget);
      expect(
        find.text(
          '블로그 글 본문에 이 링크를 넣어 주세요. 독자가 누르면 가게 지도로 가고, 누른 횟수만큼 수당이 쌓여요.',
        ),
        findsOneWidget,
      );
      expect(find.text('복사'), findsOneWidget);

      await tester.tap(find.text('복사'));
      await tester.pump();

      expect(copied, _trackingUrl);
      expect(find.text('복사했어요'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      expect(find.text('복사'), findsOneWidget);
    });

    testWidgets('A7 writes the blog count and step in clicks', (tester) async {
      await pumpCollaboration(tester, repo: _repo(_blogCounting()));

      expect(find.text('7일간 클릭 수 집계 후 지급'), findsOneWidget);
      expect(find.text('7일간 조회수 집계 후 지급'), findsNothing);
      expect(find.text('클릭 수'), findsOneWidget);
      expect(find.text('24회 클릭'), findsOneWidget);
      expect(find.text('조회수'), findsNothing);
    });

    testWidgets('A7 writes the report row in clicks for a blog', (
      tester,
    ) async {
      await pumpCollaboration(
        tester,
        repo: _repo(_blogCounting(viewReportStatus: ViewReportStatus.counting)),
      );

      expect(find.text('클릭 자료와 보상 계산 확인'), findsOneWidget);
      expect(find.text('조회 자료와 보상 계산 확인'), findsNothing);
      // 읽어 주는 이름도 같은 문구를 따른다.
      expect(find.bySemanticsLabel('클릭 자료와 보상 계산 확인, 집계 중'), findsOneWidget);
    });

    testWidgets('A7 has no tracking card while the link is not issued', (
      tester,
    ) async {
      await pumpCollaboration(
        tester,
        repo: _repo(_blogCounting(trackingUrl: null)),
      );

      expect(find.text('추적 링크'), findsNothing);
      expect(find.text('복사'), findsNothing);
    });

    testWidgets('A7 has no tracking card for a view pay collaboration', (
      tester,
    ) async {
      await pumpCollaboration(tester, repo: _repo(_counting()));

      expect(find.text('추적 링크'), findsNothing);
    });
  });
}

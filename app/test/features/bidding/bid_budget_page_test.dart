import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/bidding/presentation/pages/bid_budget_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import 'bid_harness.dart';
import 'fake_bid_repository.dart';

const _title = '이번 주에 얼마까지 쓸까요?';
const _save = '이 예산으로 입찰하기';
const _stepError = '3만 원 이상, 1만 원 단위로 넣어 주세요.';

void main() {
  setUpAll(loadAppFonts);

  testWidgets('sends a store without a budget to the budget page first', (
    tester,
  ) async {
    final repo = FakeBidRepository(budget: bidBudget(amount: null, used: 0));
    await pumpBids(tester, repo);

    expect(find.text(_title), findsOneWidget);
    expect(
      find.text('월요일 0시에 새로 시작해요. 서비스 수수료는 결제할 때 따로 보여 드려요.'),
      findsOneWidget,
    );
    for (final label in ['10만 원', '30만 원', '50만 원', '직접 입력']) {
      expect(find.text(label), findsOneWidget);
    }

    await tester.tap(find.text('30만 원'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(_save));
    await tester.pumpAndSettle();

    // 저장하면 빠른 입찰로 돌아와 새 예산을 보인다.
    expect(repo.budgetSets, [300000]);
    expect(find.text(_title), findsNothing);
    expect(find.text('빠른 입찰'), findsOneWidget);
    expect(find.text('총 300,000원'), findsOneWidget);
    expect(find.text('300,000원'), findsOneWidget);
  });

  testWidgets('rejects a custom budget that is not in 10000 won steps', (
    tester,
  ) async {
    final repo = FakeBidRepository(budget: bidBudget(amount: null, used: 0));
    await pumpBids(tester, repo, initial: AppRoutes.storeBidBudget);

    await tester.tap(find.text('직접 입력'));
    await tester.pumpAndSettle();
    expect(find.text('금액 (원)'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '35000');
    await tester.pumpAndSettle();
    await tester.tap(find.text(_save));
    await tester.pumpAndSettle();

    expect(find.text(_stepError), findsOneWidget);
    expect(repo.budgetSets, isEmpty);

    // 고치면 문구가 사라지고 저장된다.
    await tester.enterText(find.byType(TextField), '40000');
    await tester.pumpAndSettle();
    expect(find.text(_stepError), findsNothing);
    await tester.tap(find.text(_save));
    await tester.pumpAndSettle();
    expect(repo.budgetSets, [40000]);
  });

  testWidgets('preselects the current budget and toasts the server message', (
    tester,
  ) async {
    final repo = FakeBidRepository(budget: bidBudget(amount: 120000));
    await pumpBids(tester, repo, initial: AppRoutes.storeBidBudget);

    // 알약에 없는 금액이면 직접 입력이 골라져 있고 지금 값이 들어 있다.
    expect(find.text('120000'), findsOneWidget);

    repo.setBudgetError = '이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.';
    await tester.tap(find.text('10만 원'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(_save));
    await tester.pumpAndSettle();
    // 토스트로만 뜨고 단추 위 본문에는 남지 않는다.
    expect(find.text('이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(BidBudgetPage),
        matching: find.text('이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.'),
      ),
      findsNothing,
    );
    expect(find.text(_title), findsOneWidget);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.'), findsNothing);
    await tester.tap(find.text(_save));
    await tester.pumpAndSettle();
    expect(find.text('이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('does not overflow the budget page at 1.3x text scale', (
    tester,
  ) async {
    final repo = FakeBidRepository(budget: bidBudget(amount: null, used: 0));
    await pumpBids(
      tester,
      repo,
      initial: AppRoutes.storeBidBudget,
      smallPhoneLargeText: true,
    );
    await tester.tap(find.text('직접 입력'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text(_save), findsOneWidget);
  });
}

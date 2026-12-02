import 'dart:async';

import 'package:cora/features/bidding/domain/bid_repository.dart';
import 'package:cora/features/bidding/presentation/viewmodels/bid_budget_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_bid_repository.dart';

void main() {
  test('does not touch state when the screen closes while saving', () async {
    final repo = FakeBidRepository()..setBudgetGate = Completer<void>();
    final container = ProviderContainer(
      overrides: [bidRepositoryProvider.overrideWithValue(repo)],
    );
    addTearDown(container.dispose);

    final subscription = container.listen(
      bidBudgetViewModelProvider,
      (_, _) {},
    );
    await container.read(bidBudgetViewModelProvider.future);

    // 서버 응답을 기다리는 동안 화면이 닫혀 뷰모델이 버려진다.
    final saving = container
        .read(bidBudgetViewModelProvider.notifier)
        .save(300000);
    subscription.close();
    await container.pump();

    repo.setBudgetGate!.complete();
    final saved = await saving;

    expect(saved.amount, 300000);
    expect(repo.budgetSets, [300000]);
  });
}

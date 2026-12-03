import 'package:cora/features/place_links/domain/place_link_repository.dart';
import 'package:cora/features/place_links/presentation/viewmodels/pending_place_links_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_place_link_repository.dart';

Future<ProviderContainer> _open(FakePlaceLinkRepository repo) async {
  final container = ProviderContainer(
    overrides: [placeLinkRepositoryProvider.overrideWithValue(repo)],
  );
  addTearDown(container.dispose);
  // autoDispose 상태가 테스트 동안 살아 있게 듣는다.
  container.listen(pendingPlaceLinksViewModelProvider, (_, _) {});
  await container.read(pendingPlaceLinksViewModelProvider.future);
  return container;
}

void main() {
  test('removes a card after it is answered', () async {
    final repo = FakePlaceLinkRepository(
      cards: [
        placeLinkCard(id: 'a'),
        placeLinkCard(id: 'b'),
      ],
    );
    final container = await _open(repo);

    final message = await container
        .read(pendingPlaceLinksViewModelProvider.notifier)
        .answer('a', true);

    expect(message, isNull);
    expect(repo.answered.single, (id: 'a', answer: 'confirm'));
    final ids = container
        .read(pendingPlaceLinksViewModelProvider)
        .requireValue
        .map((card) => card.id);
    expect(ids, ['b']);
  });

  test('sends reject when the answer is no', () async {
    final repo = FakePlaceLinkRepository(cards: [placeLinkCard(id: 'a')]);
    final container = await _open(repo);

    await container
        .read(pendingPlaceLinksViewModelProvider.notifier)
        .answer('a', false);

    expect(repo.answered.single, (id: 'a', answer: 'reject'));
    expect(container.read(pendingPlaceLinksViewModelProvider).value, isEmpty);
  });

  test('keeps the card and shows the server message on 409', () async {
    final repo = FakePlaceLinkRepository(cards: [placeLinkCard(id: 'a')])
      ..answerFailure = const PlaceLinkFailure(
        isConflict: true,
        message: '다른 가게에 이미 연결된 곳이에요.',
      );
    final container = await _open(repo);

    final message = await container
        .read(pendingPlaceLinksViewModelProvider.notifier)
        .answer('a', true);

    expect(message, '다른 가게에 이미 연결된 곳이에요.');
    final ids = container
        .read(pendingPlaceLinksViewModelProvider)
        .requireValue
        .map((card) => card.id);
    expect(ids, ['a']);
  });

  test('says the server is unreachable when no message came back', () async {
    final repo = FakePlaceLinkRepository(cards: [placeLinkCard(id: 'a')])
      ..answerFailure = const PlaceLinkFailure();
    final container = await _open(repo);

    final message = await container
        .read(pendingPlaceLinksViewModelProvider.notifier)
        .answer('a', true);

    expect(message, '서버에 연결하지 못했어요.');
  });
}

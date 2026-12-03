import 'package:cora/features/creator_public_profile/domain/creator_public_profile_repository.dart';
import 'package:cora/features/creator_public_profile/presentation/viewmodels/creator_public_profile_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_creator_public_profile_repository.dart';

ProviderContainer _container(FakeCreatorPublicProfileRepository repo) {
  final container = ProviderContainer(
    overrides: [creatorPublicProfileRepositoryProvider.overrideWithValue(repo)],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('loads the profile', () async {
    final repo = FakeCreatorPublicProfileRepository([publicProfile()]);
    final container = _container(repo);
    final provider = creatorPublicProfileViewModelProvider('c1');
    final sub = container.listen(provider, (_, _) {});
    addTearDown(sub.close);

    final state = await container.read(provider.future);

    expect(repo.requested, ['c1']);
    expect(state.notFound, isFalse);
    expect(state.profile?.displayName, '서윤의 작은 취향');
  });

  test('exposes not found for a 404', () async {
    final repo = FakeCreatorPublicProfileRepository([
      const CreatorPublicProfileNotFound(),
    ]);
    final container = _container(repo);
    final provider = creatorPublicProfileViewModelProvider('gone');
    final sub = container.listen(provider, (_, _) {});
    addTearDown(sub.close);

    final state = await container.read(provider.future);

    expect(state.notFound, isTrue);
    expect(state.profile, isNull);
  });

  test('retries after a failure', () async {
    final repo = FakeCreatorPublicProfileRepository([
      const CreatorPublicProfileFailure(),
      publicProfile(),
    ]);
    final container = _container(repo);
    final provider = creatorPublicProfileViewModelProvider('c1');
    final sub = container.listen(provider, (_, _) {});
    addTearDown(sub.close);

    await expectLater(
      container.read(provider.future),
      throwsA(isA<CreatorPublicProfileFailure>()),
    );
    // 실패는 자동으로 다시 읽지 않는다. 화면의 `다시 시도`가 reload를 부를 때만 읽는다.
    expect(repo.requested, ['c1']);

    container.read(provider.notifier).reload();
    final state = await container.read(provider.future);

    expect(repo.requested, ['c1', 'c1']);
    expect(state.profile?.creatorId, 'c1');
  });

  test('removePost drops one post and keeps the others in order', () async {
    final repo = FakeCreatorPublicProfileRepository([publicProfile()]);
    final container = _container(repo);
    final provider = creatorPublicProfileViewModelProvider('c1');
    final sub = container.listen(provider, (_, _) {});
    addTearDown(sub.close);
    await container.read(provider.future);

    container.read(provider.notifier).removePost('post2');

    final posts = container.read(provider).requireValue.profile!.posts;
    expect(posts.map((p) => p.id), ['post1', 'post3']);
    expect(repo.requested, ['c1']);
  });
}

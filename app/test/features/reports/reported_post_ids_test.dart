import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/reports/domain/reported_post_ids.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// 로그인한 계정이 바뀌는 상황을 만들기 위한 시험용 값.
class _UserId extends Notifier<String?> {
  @override
  String? build() => 'user-1';

  void set(String? id) => state = id;
}

final _userIdProvider = NotifierProvider<_UserId, String?>(_UserId.new);

ProviderContainer _container() {
  final container = ProviderContainer(
    overrides: [
      currentUserIdProvider.overrideWith((ref) => ref.watch(_userIdProvider)),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('keeps reported posts while the same account stays signed in', () {
    final container = _container();
    container.listen(reportedPostIdsProvider, (_, _) {});

    container.read(reportedPostIdsProvider.notifier).add('p1');

    expect(container.read(reportedPostIdsProvider), {'p1'});
  });

  test('clears reported posts when another account signs in', () {
    final container = _container();
    container.listen(reportedPostIdsProvider, (_, _) {});
    container.read(reportedPostIdsProvider.notifier).add('p1');

    container.read(_userIdProvider.notifier).set(null);
    expect(container.read(reportedPostIdsProvider), isEmpty);

    container.read(_userIdProvider.notifier).set('user-2');
    expect(container.read(reportedPostIdsProvider), isEmpty);
  });
}

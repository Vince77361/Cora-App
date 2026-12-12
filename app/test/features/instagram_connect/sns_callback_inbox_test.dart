import 'package:cora/core/time/clock.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/instagram_connect/data/sns_callback_link.dart';
import 'package:cora/features/instagram_connect/presentation/viewmodels/sns_callback_inbox.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// 시험이 로그인한 사용자를 바꾸는 손 구현.
class _UserId extends Notifier<String?> {
  @override
  String? build() => 'user-1';

  void set(String? id) => state = id;
}

final _userIdProvider = NotifierProvider<_UserId, String?>(_UserId.new);

const _granted = SnsCallback.granted(code: 'haru_cup', state: 'state-1');

ProviderContainer _container() {
  final container = ProviderContainer(
    overrides: [
      currentUserIdProvider.overrideWith((ref) => ref.watch(_userIdProvider)),
      clockProvider.overrideWithValue(const SystemClock()),
    ],
  );
  addTearDown(container.dispose);
  // 앱 뿌리가 우편함을 계속 쓰는 것처럼 구독해 둔다.
  container.listen(snsCallbackInboxProvider, (_, _) {});
  return container;
}

void main() {
  test('drops a waiting callback when the user signs out', () {
    final container = _container();
    final inbox = container.read(snsCallbackInboxProvider.notifier);
    inbox.deliver(_granted);

    container.read(_userIdProvider.notifier).set(null);

    expect(container.read(snsCallbackInboxProvider), isNull);
    expect(container.read(snsCallbackInboxProvider.notifier).take(), isNull);
  });

  test('drops a waiting callback when another user signs in', () {
    final container = _container();
    container.read(snsCallbackInboxProvider.notifier).deliver(_granted);

    // 앞 사용자의 승인 링크를 다음 사용자가 complete하면 서버가 state로 거절해 엉뚱한 실패 문구가 뜬다.
    container.read(_userIdProvider.notifier).set('user-2');

    expect(container.read(snsCallbackInboxProvider), isNull);
    expect(container.read(snsCallbackInboxProvider.notifier).take(), isNull);
  });

  test('clear drops a waiting callback', () {
    final container = _container();
    final inbox = container.read(snsCallbackInboxProvider.notifier);
    inbox.deliver(_granted);

    inbox.clear();

    expect(container.read(snsCallbackInboxProvider), isNull);
    expect(inbox.take(), isNull);
  });

  test(
    'clear keeps ignoring a granted link that was already taken but still takes a denial',
    () {
      final container = _container();
      final inbox = container.read(snsCallbackInboxProvider.notifier);
      inbox.deliver(_granted);
      expect(inbox.take(), _granted);

      inbox.clear();
      // 초기 링크와 링크 스트림이 같은 승인 링크를 다시 줘도 버린다(code는 한 번만 쓸 수 있다).
      inbox.deliver(_granted);
      expect(container.read(snsCallbackInboxProvider), isNull);

      inbox.deliver(const SnsCallback.denied());
      expect(container.read(snsCallbackInboxProvider)?.denied, isTrue);
    },
  );
}

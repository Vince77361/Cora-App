import 'dart:async';

import 'package:cora/core/time/clock.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/instagram_connect/data/sns_callback_link.dart';
import 'package:cora/features/instagram_connect/presentation/viewmodels/sns_callback_inbox.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../auth/fake_auth_repository.dart';

class _Harness {
  _Harness({required this.auth}) {
    container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(auth),
        snsCallbackLinksProvider.overrideWithValue(links.stream),
        clockProvider.overrideWithValue(const SystemClock()),
      ],
    );
    addTearDown(container.dispose);
    addTearDown(links.close);
    // 앱 뿌리(CoraApp)가 계속 구독해 두는 것을 흉내 낸다.
    container.listen(snsCallbackListenerProvider, (_, _) {});
  }

  final FakeAuthRepository auth;
  final links = StreamController<Uri>();
  late final ProviderContainer container;

  SnsCallback? get inbox => container.read(snsCallbackInboxProvider);

  Future<void> send(String link) async {
    links.add(Uri.parse(link));
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }
  }
}

void main() {
  test(
    'passes an instagram callback link to the inbox when signed in',
    () async {
      final h = _Harness(
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      );

      await h.send('cora://sns-callback?platform=instagram&code=abc&state=s.t');

      expect(h.inbox?.code, 'abc');
      expect(h.inbox?.state, 's.t');
    },
  );

  test('passes a denied link to the inbox', () async {
    final h = _Harness(
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
    );

    await h.send('cora://sns-callback?platform=instagram&error=denied');

    expect(h.inbox?.denied, isTrue);
  });

  test('drops the link before sign-in', () async {
    final h = _Harness(auth: FakeAuthRepository());

    await h.send('cora://sns-callback?platform=instagram&code=abc&state=s.t');

    expect(h.inbox, isNull);
  });

  test('ignores links that are not sns callbacks', () async {
    final h = _Harness(
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
    );

    await h.send('cora://login-callback?code=abc');
    await h.send('cora://sns-callback?platform=tiktok&code=a&state=b');

    expect(h.inbox, isNull);
  });
}

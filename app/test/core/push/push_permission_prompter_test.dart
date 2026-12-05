import 'package:cora/core/push/fake_push_messaging.dart';
import 'package:cora/core/push/push_permission_prompter.dart';
import 'package:cora/core/push/push_prompt_store.dart';
import 'package:cora/core/push/push_token_registrar.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_device_repository.dart';

void main() {
  late FakePushMessaging messaging;
  late FakeDeviceRepository devices;
  late PushPromptStore store;

  PushPermissionPrompter prompter() => PushPermissionPrompter(
    messaging: messaging,
    store: store,
    registrar: PushTokenRegistrar(messaging: messaging, devices: () => devices),
  );

  setUp(() {
    messaging = FakePushMessaging(currentToken: 'token-1');
    devices = FakeDeviceRepository();
    store = InMemoryPushPromptStore();
  });

  test('asks for permission once, at the first meaningful moment', () async {
    final p = prompter();

    await p.askAt(PushAskMoment.storePublished);
    await p.askAt(PushAskMoment.firstApplication);
    await p.askAt(PushAskMoment.storePublished);

    expect(messaging.permissionRequests, 1);
    expect(await store.askedAt(), 'storePublished');
  });

  test('uploads the token right after the user allows', () async {
    await prompter().askAt(PushAskMoment.firstApplication);

    expect(devices.registered, {'token-1'});
  });

  test(
    'does not upload and does not ask again after the user declines',
    () async {
      messaging.permissionGranted = false;
      final p = prompter();

      await p.askAt(PushAskMoment.storePublished);
      await p.askAt(PushAskMoment.firstApplication);

      expect(devices.calls, isEmpty);
      expect(messaging.permissionRequests, 1);
    },
  );

  test(
    'a failing permission request does not throw and is not repeated',
    () async {
      final p = PushPermissionPrompter(
        messaging: _ThrowingPushMessaging(),
        store: store,
        registrar: PushTokenRegistrar(
          messaging: messaging,
          devices: () => devices,
        ),
      );

      await expectLater(p.askAt(PushAskMoment.storePublished), completes);
      expect(await store.askedAt(), 'storePublished');
    },
  );

  test('remembers across app restarts', () async {
    SharedPreferences.setMockInitialValues({});
    const first = SharedPreferencesPushPromptStore();
    expect(await first.askedAt(), isNull);

    await first.markAsked('storePublished');

    // 새 인스턴스(앱을 다시 켠 것)도 같은 값을 읽는다.
    expect(
      await const SharedPreferencesPushPromptStore().askedAt(),
      'storePublished',
    );
  });
}

class _ThrowingPushMessaging extends FakePushMessaging {
  @override
  Future<bool> requestPermission() async => throw StateError('boom');
}

import 'package:cora/core/push/device_repository.dart';
import 'package:cora/core/push/fake_push_messaging.dart';
import 'package:cora/core/push/push_messaging.dart';
import 'package:cora/core/push/push_providers.dart';
import 'package:cora/core/push/push_token_registrar.dart';
import 'package:cora/core/push/unregister_on_sign_out.dart';
import 'package:cora/features/auth/domain/auth_repository.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/onboarding/domain/me.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../features/onboarding/fake_me_repository.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_device_repository.dart';

void main() {
  setUpAll(loadAppFonts);

  group('PushTokenRegistrar', () {
    test('sync uploads the current token with the platform', () async {
      final devices = FakeDeviceRepository();
      final registrar = PushTokenRegistrar(
        messaging: FakePushMessaging(
          currentToken: 'token-1',
          platform: PushPlatform.android,
        ),
        devices: () => devices,
      );

      await registrar.sync();

      expect(devices.registered, {'token-1'});
      expect(devices.lastPlatform, PushPlatform.android);
    });

    test('sync does nothing without a token', () async {
      final devices = FakeDeviceRepository();
      final registrar = PushTokenRegistrar(
        messaging: FakePushMessaging(),
        devices: () => devices,
      );

      await registrar.sync();

      expect(devices.calls, isEmpty);
    });

    test('a failing upload does not throw', () async {
      final devices = FakeDeviceRepository()..failRegister = true;
      final registrar = PushTokenRegistrar(
        messaging: FakePushMessaging(currentToken: 'token-1'),
        devices: () => devices,
      );

      await registrar.sync();

      expect(devices.registered, isEmpty);
    });

    test('unregister removes the uploaded token', () async {
      final devices = FakeDeviceRepository();
      final registrar = PushTokenRegistrar(
        messaging: FakePushMessaging(currentToken: 'token-1'),
        devices: () => devices,
      );
      await registrar.sync();

      await registrar.unregister();

      expect(devices.calls, ['register:token-1', 'unregister:token-1']);
      expect(devices.registered, isEmpty);
    });

    test(
      'unregister gives up on a slow connection and does not throw',
      () async {
        final devices = FakeDeviceRepository()
          ..holdUnregister = Future<void>.delayed(const Duration(seconds: 5));
        final registrar = PushTokenRegistrar(
          messaging: FakePushMessaging(currentToken: 'token-1'),
          devices: () => devices,
          unregisterTimeout: const Duration(milliseconds: 20),
        );
        await registrar.sync();

        await registrar.unregister();

        expect(devices.calls, contains('unregister:token-1'));
      },
    );

    test('unregister swallows a failing request', () async {
      final devices = FakeDeviceRepository()..failUnregister = true;
      final registrar = PushTokenRegistrar(
        messaging: FakePushMessaging(currentToken: 'token-1'),
        devices: () => devices,
      );
      await registrar.sync();

      await expectLater(registrar.unregister(), completes);
    });
  });

  group('in the app', () {
    late FakeDeviceRepository devices;
    late FakePushMessaging messaging;
    late PushTokenRegistrar registrar;

    setUp(() {
      devices = FakeDeviceRepository();
      messaging = FakePushMessaging(currentToken: 'token-1');
      registrar = PushTokenRegistrar(
        messaging: messaging,
        devices: () => devices,
      );
    });

    FakeAuthRepository signedIn() =>
        FakeAuthRepository(session: FakeAuthRepository.signedInSession);

    // main.dart와 같은 조립: 로그아웃 직전에 등록을 푸는 인증 저장소로 감싼다.
    AuthRepository wrap(FakeAuthRepository auth) =>
        UnregisterOnSignOutAuthRepository(
          auth,
          beforeSignOut: registrar.unregister,
        );

    Future<void> pump(
      WidgetTester tester, {
      required FakeAuthRepository auth,
      FakeMeRepository? me,
    }) => pumpCoraApp(
      tester,
      auth: auth,
      me: me ?? FakeMeRepository(role: UserRole.store),
      overrides: [
        authRepositoryProvider.overrideWithValue(wrap(auth)),
        pushMessagingProvider.overrideWithValue(messaging),
        pushTokenRegistrarProvider.overrideWithValue(registrar),
        deviceRepositoryProvider.overrideWithValue(devices),
      ],
    );

    testWidgets(
      'registers the token after sign in and unregisters it before sign out',
      (tester) async {
        // 하나의 기록에 로그아웃과 해제를 함께 남겨 순서를 본다.
        final events = <String>[];
        final auth = _RecordingAuth(events);
        devices = _RecordingDevices(events, auth);
        await pump(tester, auth: auth);

        expect(devices.registered, {'token-1'});
        expect(devices.lastPlatform, PushPlatform.ios);

        await containerOf(tester).read(authRepositoryProvider).signOut();
        await tester.pumpAndSettle();

        // 등록을 푼 뒤에 로그아웃한다. 해제가 도는 동안 세션이 아직 살아 있어야 한다(로그인이 살아 있을 때만 풀 수 있다).
        expect(events, ['unregister(session alive)', 'signOut']);
        expect(devices.calls, ['register:token-1', 'unregister:token-1']);
        expect(devices.registered, isEmpty);
        expect(auth.signOutCalls, 1);
      },
    );

    testWidgets('signs out even when unregistering fails', (tester) async {
      final auth = signedIn();
      await pump(tester, auth: auth);
      devices.failUnregister = true;

      await containerOf(tester).read(authRepositoryProvider).signOut();
      await tester.pumpAndSettle();

      expect(auth.signOutCalls, 1);
    });

    testWidgets('registers after the user signs in, not before', (
      tester,
    ) async {
      final auth = FakeAuthRepository();
      await pump(tester, auth: auth);
      expect(devices.calls, isEmpty);

      await auth.verifyPhoneCode(
        phoneDigits: '01000000001',
        code: FakeAuthRepository.acceptedCode,
      );
      await tester.pumpAndSettle();

      expect(devices.registered, {'token-1'});
    });

    testWidgets('uploads a refreshed token while signed in', (tester) async {
      await pump(tester, auth: signedIn());

      messaging.refreshToken('token-2');
      await tester.pumpAndSettle();

      expect(devices.registered, {'token-1', 'token-2'});
    });

    testWidgets('does not upload a refreshed token while signed out', (
      tester,
    ) async {
      await pump(tester, auth: FakeAuthRepository());

      messaging.refreshToken('token-2');
      await tester.pumpAndSettle();

      expect(devices.calls, isEmpty);
    });

    testWidgets('waits for consent before registering', (tester) async {
      final me = FakeMeRepository(
        role: UserRole.store,
        consentRequired: true,
        consentReason: ConsentReason.versionChanged,
      );
      await pump(tester, auth: signedIn(), me: me);

      // 서버는 동의 전의 기기 등록을 막는다. 동의 화면 안에서는 올리지 않는다.
      expect(devices.calls, isEmpty);

      me.clearConsent();
      containerOf(tester).invalidate(meViewModelProvider);
      await tester.pumpAndSettle();

      expect(devices.registered, {'token-1'});
    });
  });
}

/// 로그아웃이 불린 순서를 [events]에 남기는 가짜 인증 저장소.
class _RecordingAuth extends FakeAuthRepository {
  _RecordingAuth(this.events)
    : super(session: FakeAuthRepository.signedInSession);

  final List<String> events;

  @override
  Future<void> signOut() async {
    events.add('signOut');
    await super.signOut();
  }
}

/// 해제가 불린 순서와 그때 세션이 살아 있었는지를 [events]에 남기는 가짜 기기 저장소.
class _RecordingDevices extends FakeDeviceRepository {
  _RecordingDevices(this.events, this.auth);

  final List<String> events;
  final FakeAuthRepository auth;

  @override
  Future<void> unregister(String token) {
    events.add(
      'unregister(session ${auth.currentSession != null ? 'alive' : 'gone'})',
    );
    return super.unregister(token);
  }
}

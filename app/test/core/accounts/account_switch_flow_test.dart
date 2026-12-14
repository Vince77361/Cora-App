import 'dart:async';

import 'package:cora/core/accounts/account_providers.dart';
import 'package:cora/core/accounts/account_switch_sheet.dart';
import 'package:cora/core/accounts/account_texts.dart';
import 'package:cora/core/accounts/forget_on_sign_out.dart';
import 'package:cora/core/accounts/saved_account_tile.dart';
import 'package:cora/core/accounts/saved_accounts_repository.dart';
import 'package:cora/core/accounts/saved_accounts_section.dart';
import 'package:cora/core/accounts/session_transfer.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/push/push_providers.dart';
import 'package:cora/core/push/fake_push_messaging.dart';
import 'package:cora/core/push/device_repository.dart';
import 'package:cora/features/account_deletion/presentation/pages/account_deletion_page.dart';
import 'package:cora/features/auth/domain/account_suspended_provider.dart';
import 'package:cora/features/store_home/presentation/pages/store_me_page.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/domain/auth_session.dart';
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/auth/presentation/pages/phone_verify_page.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/settings/presentation/pages/settings_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../features/onboarding/fake_me_repository.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../push/fake_device_repository.dart';
import 'fake_session_transfer.dart';

const _a = 'user-1';
const _b = 'user-b';
const _c = 'user-c';

/// 로그인한 광고주 `user-1`(번호 010-****-9100)과 이 기기에 저장된 다른 계정을 가진 앱.
class _World {
  _World({
    required this.auth,
    required this.accounts,
    required this.transfer,
    required this.devices,
    required this.me,
  });

  final FakeAuthRepository auth;
  final InMemorySavedAccountsRepository accounts;
  final FakeSessionTransfer transfer;
  final FakeDeviceRepository devices;
  final FakeMeRepository me;

  Future<List<String>> savedIds() async => [
    for (final a in await accounts.list()) a.userId,
  ];
}

Future<_World> _pump(
  WidgetTester tester, {
  bool signedIn = true,
  UserRole? role = UserRole.store,
  Map<String, UserRole?> saved = const {},
}) async {
  usePhone(tester);
  final auth = signedIn
      ? FakeAuthRepository(
          session: FakeAuthRepository.signedInSession,
          currentPhone: '01000009100',
        )
      : FakeAuthRepository();
  final accounts = InMemorySavedAccountsRepository();
  final transfer = FakeSessionTransfer(
    auth,
    phones: {_a: '01000009100', _b: '01000001234', _c: '01000005678'},
  );
  final devices = FakeDeviceRepository();
  final me = FakeMeRepository(role: role);
  var minute = 0;
  for (final entry in saved.entries) {
    await accounts.upsert(
      userId: entry.key,
      session: FakeSessionTransfer.sessionOf(entry.key),
      now: DateTime.utc(2026, 12, 1, 9, minute++),
      maskedPhone: switch (entry.key) {
        _b => '010-****-1234',
        _c => '010-****-5678',
        _ => '010-****-9100',
      },
      role: entry.value,
    );
  }
  await pumpCoraApp(
    tester,
    auth: auth,
    me: me,
    overrides: [
      // main.dart와 같은 조립: 로그아웃한 계정을 목록에서 지우는 감싼 인증 저장소.
      authRepositoryProvider.overrideWith(
        (ref) => accountAwareAuthRepository(ref, auth),
      ),
      savedAccountsRepositoryProvider.overrideWithValue(accounts),
      sessionTransferProvider.overrideWithValue(transfer),
      pushMessagingProvider.overrideWithValue(
        FakePushMessaging(currentToken: 'push-token'),
      ),
      deviceRepositoryProvider.overrideWithValue(devices),
    ],
  );
  return _World(
    auth: auth,
    accounts: accounts,
    transfer: transfer,
    devices: devices,
    me: me,
  );
}

/// 맨 위 화면의 경로(밀어 연 화면도 보인다).
String _topPath(WidgetTester tester) =>
    routerOf(tester).routerDelegate.currentConfiguration.last.matchedLocation;

Future<void> _openSettingsSheet(WidgetTester tester) async {
  routerOf(tester).push(AppRoutes.settings);
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(SettingsPage.switchAccountKey));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  group('login screen', () {
    testWidgets('lists the saved accounts above the buttons', (tester) async {
      await _pump(
        tester,
        signedIn: false,
        saved: {_b: UserRole.store, _c: null},
      );

      expect(find.byType(LoginPage), findsOneWidget);
      expect(find.text(AccountTexts.continueAs), findsOneWidget);
      expect(find.text('010-****-1234'), findsOneWidget);
      expect(find.text('광고주'), findsOneWidget);
      expect(find.text('010-****-5678'), findsOneWidget);
      expect(find.text('역할 미정'), findsOneWidget);
      // 기존 단추들 위에 있다.
      final title = tester.getTopLeft(
        find.byKey(SavedAccountsSection.titleKey),
      );
      final phoneButton = tester.getTopLeft(find.text('휴대폰 번호로 시작하기'));
      expect(title.dy, lessThan(phoneButton.dy));
      // 기존 단추들은 그대로 있다.
      expect(find.text('카카오로 계속하기'), findsOneWidget);
      expect(find.text('네이버로 계속하기'), findsOneWidget);
    });

    testWidgets('looks the same as before when nothing is saved', (
      tester,
    ) async {
      await _pump(tester, signedIn: false);

      expect(find.text(AccountTexts.continueAs), findsNothing);
      expect(find.byType(SavedAccountTile), findsNothing);
    });

    testWidgets('continuing as a saved account needs no phone code', (
      tester,
    ) async {
      final w = await _pump(
        tester,
        signedIn: false,
        saved: {_b: UserRole.store},
      );
      w.me.userId = _b;

      await tester.tap(find.byKey(SavedAccountsSection.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(w.auth.currentSession?.userId, _b);
      expect(w.auth.verifyAttempts, isEmpty);
      expect(w.auth.phoneCodeRequests, isEmpty);
      expect(w.auth.signOutCalls, 0);
      expect(find.byType(LoginPage), findsNothing);
    });

    testWidgets('a dead saved account shows a toast and is removed', (
      tester,
    ) async {
      final w = await _pump(
        tester,
        signedIn: false,
        saved: {_b: UserRole.store, _c: UserRole.creator},
      );
      w.transfer.prepareErrors[_b] = const SessionRestoreException(
        permanent: true,
      );

      await tester.tap(find.byKey(SavedAccountsSection.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(find.text(AccountTexts.reloginNeeded), findsOneWidget);
      expect(find.byKey(SavedAccountsSection.accountKey(_b)), findsNothing);
      expect(find.byKey(SavedAccountsSection.accountKey(_c)), findsOneWidget);
      expect(await w.savedIds(), [_c]);
      // 로그인 화면에 그대로 머문다.
      expect(find.byType(LoginPage), findsOneWidget);
      expect(w.auth.currentSession, isNull);
    });

    testWidgets('no session or token shows up in the screen or the logs', (
      tester,
    ) async {
      final printed = <String>[];
      final original = debugPrint;
      debugPrint = (message, {wrapWidth}) => printed.add(message ?? '');
      final w = await _pump(
        tester,
        signedIn: false,
        saved: {_b: UserRole.store},
      );
      w.transfer.prepareErrors[_b] = const SessionRestoreException(
        permanent: true,
      );

      await tester.tap(find.byKey(SavedAccountsSection.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(find.textContaining('tok:'), findsNothing);
      expect(printed.join('\n'), isNot(contains('tok:')));
      // 시험이 끝나기 전에 되돌려야 한다(되돌리지 않으면 프레임워크가 시험을 실패로 본다).
      debugPrint = original;
    });

    testWidgets('a network failure keeps the account and says to try later', (
      tester,
    ) async {
      final w = await _pump(
        tester,
        signedIn: false,
        saved: {_b: UserRole.store},
      );
      w.transfer.prepareErrors[_b] = const SessionRestoreException(
        permanent: false,
      );

      await tester.tap(find.byKey(SavedAccountsSection.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(find.text(AccountTexts.tryLater), findsOneWidget);
      expect(find.byKey(SavedAccountsSection.accountKey(_b)), findsOneWidget);
      expect(await w.savedIds(), [_b]);
    });

    testWidgets('shows a long list in a few rows that scroll', (tester) async {
      await _pump(
        tester,
        signedIn: false,
        saved: {for (var i = 1; i <= 5; i++) 'user-$i': null},
      );

      expect(find.byType(SavedAccountTile), findsWidgets);
      expect(tester.takeException(), isNull);
      // 아래 버튼이 화면 밖으로 밀리지 않는다.
      final size = tester.view.physicalSize / tester.view.devicePixelRatio;
      expect(
        tester.getBottomLeft(find.text('네이버로 계속하기')).dy,
        lessThan(size.height),
      );
    });
  });

  group('saving', () {
    testWidgets('the signed-in account is saved with its phone and role', (
      tester,
    ) async {
      final w = await _pump(tester);

      final list = await w.accounts.list();
      expect(list.map((a) => a.userId), [_a]);
      expect(list.single.maskedPhone, '010-****-9100');
      expect(list.single.role, UserRole.store);
    });

    testWidgets('a refreshed token replaces the saved session', (tester) async {
      final w = await _pump(tester);

      w.auth.setSession(
        const AuthSession(userId: _a, accessToken: 'token-refreshed'),
      );
      await tester.pumpAndSettle();

      expect(await w.accounts.list(), hasLength(1));
      expect(await w.accounts.sessionOf(_a), 'tok:$_a:token-refreshed');
    });

    testWidgets('signing in as another account adds it to the list', (
      tester,
    ) async {
      final w = await _pump(tester, signedIn: false);
      w.auth.sessionAfterSignIn = const AuthSession(
        userId: _c,
        accessToken: 'token-c',
      );
      w.auth.currentPhone = '01000005678';
      w.me.userId = _c;

      await w.auth.signInWithKakao();
      await tester.pumpAndSettle();

      expect(await w.savedIds(), [_c]);
    });
  });

  group('settings and the sheet', () {
    testWidgets('the settings link opens a sheet with the saved accounts', (
      tester,
    ) async {
      await _pump(tester, saved: {_b: UserRole.creator});

      await _openSettingsSheet(tester);

      expect(find.byType(AccountSwitchSheet), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(AccountSwitchSheet),
          matching: find.text(AccountTexts.switchTitle),
        ),
        findsOneWidget,
      );
      Finder inSheet(String text) => find.descendant(
        of: find.byType(AccountSwitchSheet),
        matching: find.text(text),
      );
      expect(inSheet('010-****-9100'), findsOneWidget);
      expect(inSheet('광고주'), findsOneWidget);
      expect(inSheet('010-****-1234'), findsOneWidget);
      expect(inSheet('크리에이터'), findsOneWidget);
      expect(find.text(AccountTexts.addAccount), findsOneWidget);
      // 지금 계정에만 체크(지금 계정이라는 표시)가 있다.
      expect(
        find.bySemanticsLabel(RegExp('010-\\*\\*\\*\\*-9100.*지금 계정')),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel(RegExp('1234.*지금 계정')), findsNothing);
    });

    testWidgets('picking an account switches without signing out', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.me.userId = _b;
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(w.auth.currentSession?.userId, _b);
      expect(w.auth.signOutCalls, 0);
      // 떠난 계정도 목록에 있다.
      expect(await w.savedIds(), unorderedEquals([_a, _b]));
      // 설정 화면은 옛 계정의 것이라 닫히고, 새 계정의 첫 화면으로 간다.
      expect(find.byType(SettingsPage), findsNothing);
      expect(_topPath(tester), isNot(AppRoutes.settings));
      expect(find.byType(AccountSwitchSheet), findsNothing);
    });

    testWidgets('switching resets the per-user state like a fresh sign-in', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.me.userId = _b;
      final container = containerOf(tester);
      await _openSettingsSheet(tester);
      expect(container.read(accountSuspendedProvider), isFalse);
      container.read(accountSuspendedProvider.notifier).markSuspended();
      expect(container.read(accountSuspendedProvider), isTrue);
      container.read(accountSuspendedProvider.notifier).clear();
      final meReads = w.me.fetchCalls;

      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pumpAndSettle();

      // 내 정보를 새 계정으로 다시 읽었다.
      expect(w.me.fetchCalls, greaterThan(meReads));
      expect(container.read(accountSuspendedProvider), isFalse);
    });

    testWidgets(
      'moves the push registration from the old account to the new one',
      (tester) async {
        final w = await _pump(tester, saved: {_b: UserRole.store});
        w.me.userId = _b;
        expect(w.devices.calls, ['register:push-token']);
        await _openSettingsSheet(tester);

        await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
        await tester.pumpAndSettle();

        // 떠나는 계정의 등록을 풀고(옛 계정으로), 들어온 계정으로 다시 올린다. 두 계정의 알림이 섞이지 않는다.
        expect(w.devices.calls, [
          'register:push-token',
          'unregister:push-token',
          'register:push-token',
        ]);
        expect(w.devices.registered, {'push-token'});
      },
    );

    testWidgets(
      'a dead account shows the toast, is removed and the current account stays',
      (tester) async {
        final w = await _pump(tester, saved: {_b: UserRole.store});
        w.transfer.prepareErrors[_b] = const SessionRestoreException(
          permanent: true,
        );
        await _openSettingsSheet(tester);

        await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
        await tester.pumpAndSettle();

        expect(find.text(AccountTexts.reloginNeeded), findsOneWidget);
        expect(await w.savedIds(), [_a]);
        expect(w.auth.currentSession?.userId, _a);
        expect(w.auth.signOutCalls, 0);
        // 지금 계정에 머문다(설정 화면 그대로).
        expect(find.byType(SettingsPage), findsOneWidget);
        // 푸시 등록도 건드리지 않았다.
        expect(w.devices.calls, ['register:push-token']);
      },
    );

    testWidgets('picking the current account just closes the sheet', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_a)));
      await tester.pumpAndSettle();

      expect(find.byType(AccountSwitchSheet), findsNothing);
      expect(find.byType(SettingsPage), findsOneWidget);
      expect(w.transfer.calls, isEmpty);
    });
  });

  group('adding another account', () {
    testWidgets('opens the login screen without signing out and can go back', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.addKey));
      await tester.pumpAndSettle();

      expect(find.byType(LoginPage), findsOneWidget);
      expect(_topPath(tester), AppRoutes.login);
      expect(w.auth.signOutCalls, 0);
      expect(w.auth.currentSession?.userId, _a);
      // 지금 계정은 저장되어 있다. 저장된 계정 줄에는 지금 계정이 빠지고 다른 계정만 보인다.
      expect(await w.savedIds(), contains(_a));
      expect(find.byKey(SavedAccountsSection.accountKey(_b)), findsOneWidget);
      expect(find.byKey(SavedAccountsSection.accountKey(_a)), findsNothing);

      await tester.tap(find.byKey(LoginPage.backKey));
      await tester.pumpAndSettle();

      expect(find.byType(SettingsPage), findsOneWidget);
      expect(w.auth.currentSession?.userId, _a);
      expect(containerOf(tester).read(addingAccountProvider), isFalse);
    });

    testWidgets('the system back button also returns to the original account', (
      tester,
    ) async {
      final w = await _pump(tester);
      await _openSettingsSheet(tester);
      await tester.tap(find.byKey(AccountSwitchSheet.addKey));
      await tester.pumpAndSettle();
      expect(find.byType(LoginPage), findsOneWidget);

      await systemBack(tester);

      expect(find.byType(SettingsPage), findsOneWidget);
      expect(w.auth.currentSession?.userId, _a);
      expect(containerOf(tester).read(addingAccountProvider), isFalse);
    });

    testWidgets(
      'signing in as a new account adds it and leaves the login screen',
      (tester) async {
        final w = await _pump(tester);
        await _openSettingsSheet(tester);
        await tester.tap(find.byKey(AccountSwitchSheet.addKey));
        await tester.pumpAndSettle();
        w.auth.sessionAfterSignIn = const AuthSession(
          userId: _c,
          accessToken: 'token-c',
        );
        w.auth.currentPhone = '01000005678';
        w.me.userId = _c;

        await tester.tap(find.byKey(LoginPage.kakaoKey));
        await tester.pumpAndSettle();

        expect(w.auth.currentSession?.userId, _c);
        expect(find.byType(LoginPage), findsNothing);
        expect(await w.savedIds(), unorderedEquals([_a, _c]));
        expect(containerOf(tester).read(addingAccountProvider), isFalse);
      },
    );

    testWidgets(
      'signing in as the same account again also leaves the login screen',
      (tester) async {
        final w = await _pump(tester);
        await _openSettingsSheet(tester);
        await tester.tap(find.byKey(AccountSwitchSheet.addKey));
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(LoginPage.kakaoKey));
        await tester.pumpAndSettle();

        expect(find.byType(LoginPage), findsNothing);
        expect(await w.savedIds(), [_a]);
      },
    );

    testWidgets(
      'signing in with a phone code as a new account leaves the login screens',
      (tester) async {
        final w = await _pump(tester);
        await _openSettingsSheet(tester);
        await tester.tap(find.byKey(AccountSwitchSheet.addKey));
        await tester.pumpAndSettle();
        w.auth.sessionAfterSignIn = const AuthSession(
          userId: _c,
          accessToken: 'token-c',
        );
        w.auth.currentPhone = '01000005678';
        w.me.userId = _c;

        await tester.tap(find.text('휴대폰 번호로 시작하기'));
        await tester.pumpAndSettle();
        expect(find.byType(PhoneVerifyPage), findsOneWidget);
        Future<void> press(String digits) async {
          for (final digit in digits.split('')) {
            await tester.tap(
              find.descendant(
                of: find.byKey(PhoneVerifyPage.keypadKey),
                matching: find.text(digit),
              ),
            );
            await tester.pump();
          }
          await tester.pumpAndSettle();
        }

        await press('00005678');
        await press(FakeAuthRepository.acceptedCode);
        await tester.tap(find.text('확인'));
        await tester.pumpAndSettle();

        expect(w.auth.currentSession?.userId, _c);
        expect(find.byType(PhoneVerifyPage), findsNothing);
        expect(find.byType(LoginPage), findsNothing);
        expect(await w.savedIds(), unorderedEquals([_a, _c]));
      },
    );

    testWidgets('the old account push registration is released while adding', (
      tester,
    ) async {
      final w = await _pump(tester);
      expect(w.devices.calls, ['register:push-token']);
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.addKey));
      await tester.pumpAndSettle();

      // 새 계정이 로그인하는 동안 옛 계정의 알림이 이 기기로 오지 않는다.
      expect(w.devices.calls, ['register:push-token', 'unregister:push-token']);
      expect(w.devices.registered, isEmpty);
    });

    testWidgets(
      'backing out puts the push registration of the original account back',
      (tester) async {
        final w = await _pump(tester);
        await _openSettingsSheet(tester);
        await tester.tap(find.byKey(AccountSwitchSheet.addKey));
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(LoginPage.backKey));
        await tester.pumpAndSettle();

        expect(w.devices.calls, [
          'register:push-token',
          'unregister:push-token',
          'register:push-token',
        ]);
        expect(w.devices.registered, {'push-token'});
      },
    );

    testWidgets(
      'signing in again as the same account puts the push registration back',
      (tester) async {
        final w = await _pump(tester);
        await _openSettingsSheet(tester);
        await tester.tap(find.byKey(AccountSwitchSheet.addKey));
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(LoginPage.kakaoKey));
        await tester.pumpAndSettle();

        expect(w.devices.registered, {'push-token'});
      },
    );

    testWidgets(
      'signing in as a new account does not put the old registration back',
      (tester) async {
        final w = await _pump(tester);
        await _openSettingsSheet(tester);
        await tester.tap(find.byKey(AccountSwitchSheet.addKey));
        await tester.pumpAndSettle();
        w.auth.sessionAfterSignIn = const AuthSession(
          userId: _c,
          accessToken: 'token-c',
        );
        w.me.userId = _c;

        await tester.tap(find.byKey(LoginPage.kakaoKey));
        await tester.pumpAndSettle();

        // 옛 계정(user-1)의 등록이 되살아난 채로 남지 않는다. 마지막 등록은 새 계정의 생애 주기가 올린 것이다.
        expect(w.devices.calls.take(2), [
          'register:push-token',
          'unregister:push-token',
        ]);
        expect(w.devices.registered, {'push-token'});
        expect(w.auth.currentSession?.userId, _c);
      },
    );

    testWidgets('a signed-out user cannot start it', (tester) async {
      await _pump(tester, signedIn: false);
      final container = containerOf(tester);

      container.read(addingAccountProvider.notifier).begin();

      expect(container.read(addingAccountProvider), isFalse);
    });
  });

  group('while a switch is running', () {
    testWidgets('the sheet locks its rows and shows the loading state', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.me.userId = _b;
      final gate = Completer<void>();
      w.transfer.prepareGate = gate;
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pump();

      expect(find.text('불러오는 중'), findsOneWidget);
      expect(
        tester
            .widget<SavedAccountTile>(
              find.byKey(AccountSwitchSheet.accountKey(_a)),
            )
            .onTap,
        isNull,
      );
      // 더하기 줄도 잠긴다: 눌러도 아무 일이 없다.
      await tester.tap(find.byKey(AccountSwitchSheet.addKey));
      await tester.pump();
      expect(find.byType(LoginPage), findsNothing);

      gate.complete();
      await tester.pumpAndSettle();

      expect(find.text('불러오는 중'), findsNothing);
      expect(w.auth.currentSession?.userId, _b);
      expect(find.byType(AccountSwitchSheet), findsNothing);
      expect(containerOf(tester).read(switchingAccountProvider), isFalse);
    });

    testWidgets('dragging the sheet down does not close it during a switch', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.me.userId = _b;
      final gate = Completer<void>();
      w.transfer.prepareGate = gate;
      await _openSettingsSheet(tester);
      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pump();

      await tester.drag(find.byType(AccountSwitchSheet), const Offset(0, 500));
      await tester.pumpAndSettle(const Duration(milliseconds: 100));

      expect(find.byType(AccountSwitchSheet), findsOneWidget);
      expect(find.byType(SettingsPage), findsOneWidget);

      gate.complete();
      await tester.pumpAndSettle();

      expect(w.auth.currentSession?.userId, _b);
      expect(find.byType(AccountSwitchSheet), findsNothing);
    });

    testWidgets('a failed early refresh shows the try-later toast and stays', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.transfer.refreshCurrentFails = true;
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(find.text(AccountTexts.tryLater), findsOneWidget);
      expect(w.auth.currentSession?.userId, _a);
      // 그 계정은 지워지지 않는다(일시 실패).
      expect(await w.savedIds(), unorderedEquals([_a, _b]));
      expect(find.byType(SettingsPage), findsOneWidget);
    });

    testWidgets('the sheet closing late never pops the page underneath', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.me.userId = _b;
      final gate = Completer<void>();
      w.transfer.prepareGate = gate;
      await _openSettingsSheet(tester);
      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pump();
      // 사용자가 시스템 뒤로로 시트를 닫으려 해도(전환 중이라 막힌다) 아래 화면이 닫히지 않는다.
      await systemBack(tester);
      expect(find.byType(AccountSwitchSheet), findsOneWidget);

      gate.complete();
      await tester.pumpAndSettle();

      expect(w.auth.currentSession?.userId, _b);
    });

    testWidgets('the login screen locks the rows and the other buttons', (
      tester,
    ) async {
      final w = await _pump(
        tester,
        signedIn: false,
        saved: {_b: UserRole.store, _c: UserRole.creator},
      );
      w.me.userId = _b;
      final gate = Completer<void>();
      w.transfer.prepareGate = gate;

      await tester.tap(find.byKey(SavedAccountsSection.accountKey(_b)));
      await tester.pump();

      expect(find.text('불러오는 중'), findsOneWidget);
      expect(
        tester
            .widget<SavedAccountTile>(
              find.byKey(SavedAccountsSection.accountKey(_c)),
            )
            .onTap,
        isNull,
      );
      // 다른 로그인 단추도 잠겨 있다.
      await tester.tap(find.byKey(LoginPage.kakaoKey));
      await tester.pump();
      expect(w.auth.kakaoCalls, 0);

      gate.complete();
      await tester.pumpAndSettle();

      expect(find.text('불러오는 중'), findsNothing);
      expect(w.auth.currentSession?.userId, _b);
    });

    testWidgets('the loading state is gone after a failed switch', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      w.transfer.prepareErrors[_b] = const SessionRestoreException(
        permanent: true,
      );
      await _openSettingsSheet(tester);

      await tester.tap(find.byKey(AccountSwitchSheet.accountKey(_b)));
      await tester.pumpAndSettle();

      expect(find.text('불러오는 중'), findsNothing);
      expect(containerOf(tester).read(switchingAccountProvider), isFalse);
      expect(find.text(AccountTexts.reloginNeeded), findsOneWidget);
    });
  });

  group('signing out and leaving', () {
    testWidgets('signing out removes only that account', (tester) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      routerOf(tester).push(AppRoutes.settings);
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(SettingsPage.signOutKey));
      await tester.pumpAndSettle();

      expect(w.auth.signOutCalls, 1);
      expect(await w.savedIds(), [_b]);
      // 로그인 첫 화면에 남은 계정이 `저장된 계정으로 계속하기`로 보인다.
      expect(find.byType(LoginPage), findsOneWidget);
      expect(find.text(AccountTexts.continueAs), findsOneWidget);
      expect(find.byKey(SavedAccountsSection.accountKey(_b)), findsOneWidget);
    });

    testWidgets('signing out the last account leaves an empty list', (
      tester,
    ) async {
      final w = await _pump(tester);
      routerOf(tester).push(AppRoutes.settings);
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(SettingsPage.signOutKey));
      await tester.pumpAndSettle();

      expect(await w.savedIds(), isEmpty);
      expect(find.text(AccountTexts.continueAs), findsNothing);
    });

    testWidgets('deleting the account removes it from the list', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      routerOf(tester).push(AppRoutes.accountDeletion);
      await tester.pumpAndSettle();

      // 탈퇴가 받아들여지면 앱은 로그아웃한다.
      await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
      await tester.pumpAndSettle();

      expect(w.auth.signOutCalls, 1);
      expect(await w.savedIds(), [_b]);
    });

    testWidgets('signing out from the suspended notice removes the account', (
      tester,
    ) async {
      final w = await _pump(tester, saved: {_b: UserRole.store});
      containerOf(
        tester,
      ).read(accountSuspendedProvider.notifier).markSuspended();
      await tester.pumpAndSettle();
      expect(_topPath(tester), AppRoutes.accountSuspended);

      await tester.tap(find.text('로그아웃'));
      await tester.pumpAndSettle();

      expect(w.auth.signOutCalls, 1);
      expect(await w.savedIds(), [_b]);
    });
  });

  group('profile menu', () {
    testWidgets('has the account switch row before sign out', (tester) async {
      await _pump(tester, role: UserRole.store, saved: {_b: null});
      routerOf(tester).push(AppRoutes.profile);
      await tester.pumpAndSettle();

      final switchRow = tester.getTopLeft(find.text(AccountTexts.switchTitle));
      final signOutRow = tester.getTopLeft(find.text('로그아웃'));
      expect(switchRow.dy, lessThan(signOutRow.dy));

      await tester.tap(find.text(AccountTexts.switchTitle));
      await tester.pumpAndSettle();

      expect(find.byType(AccountSwitchSheet), findsOneWidget);
      expect(find.text('010-****-1234'), findsOneWidget);
      expect(find.text('역할 미정'), findsOneWidget);
    });
  });

  group('store my menu', () {
    testWidgets('has the account switch row between settings and sign out', (
      tester,
    ) async {
      await _pump(tester, role: UserRole.store, saved: {_b: UserRole.creator});
      routerOf(tester).push(AppRoutes.storeMe);
      await tester.pumpAndSettle();

      final settingsRow = tester.getTopLeft(find.text(StoreMePage.settings));
      final switchRow = tester.getTopLeft(find.text(AccountTexts.switchTitle));
      final signOutRow = tester.getTopLeft(find.text(StoreMePage.signOut));
      expect(settingsRow.dy, lessThan(switchRow.dy));
      expect(switchRow.dy, lessThan(signOutRow.dy));

      await tester.tap(find.text(AccountTexts.switchTitle));
      await tester.pumpAndSettle();

      expect(find.byType(AccountSwitchSheet), findsOneWidget);
      expect(find.text('010-****-1234'), findsOneWidget);
      expect(find.text('크리에이터'), findsOneWidget);
    });
  });
}

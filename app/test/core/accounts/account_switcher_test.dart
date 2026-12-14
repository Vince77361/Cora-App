import 'package:cora/core/accounts/account_switcher.dart';
import 'package:cora/core/accounts/saved_accounts_repository.dart';
import 'package:cora/core/accounts/session_transfer.dart';
import 'package:cora/features/auth/domain/auth_session.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../support/fake_clock.dart';
import 'fake_session_transfer.dart';

/// 순서를 보려고 푸시와 세션 이동을 한 목록에 함께 적는다.
class _Env {
  _Env() {
    auth = FakeAuthRepository(
      session: const AuthSession(userId: 'a', accessToken: 'a1'),
      currentPhone: '01000009100',
    );
    transfer = FakeSessionTransfer(
      auth,
      phones: {'a': '01000009100', 'b': '01000001234'},
    );
    final calls = log;
    // 세션 이동기의 호출도 같은 기록에 남긴다.
    transfer = _LoggingTransfer(transfer, calls);
    switcher = AccountSwitcher(
      accounts: accounts,
      transfer: transfer,
      clock: clock,
      currentUserId: () => auth.currentSession?.userId,
      currentPhone: () => auth.currentPhone,
      // 내 정보는 사용자 a의 것만 읽혀 있다(운영의 provider도 ID가 맞을 때만 역할을 준다).
      currentRole: () => auth.currentSession?.userId == 'a' ? role : null,
      unregisterPush: () async {
        calls.add('push.unregister');
        // 푸시 해제를 기다리는 사이 일어나는 일(떠나는 계정의 토큰 갱신)을 시험이 끼워 넣는다.
        await duringUnregister?.call();
      },
      syncPush: () async => calls.add('push.sync'),
      onChanged: () => changes++,
    );
  }

  late final FakeAuthRepository auth;
  late SessionTransfer transfer;
  late final AccountSwitcher switcher;
  final accounts = InMemorySavedAccountsRepository();
  final clock = FakeClock();
  final log = <String>[];
  UserRole? role = UserRole.creator;
  int changes = 0;
  Future<void> Function()? duringUnregister;

  FakeSessionTransfer get fake =>
      (transfer as _LoggingTransfer).inner as FakeSessionTransfer;

  Future<void> saveB([String token = 'old']) => accounts.upsert(
    userId: 'b',
    session: FakeSessionTransfer.sessionOf('b', token),
    now: clock.now().subtract(const Duration(days: 1)),
    maskedPhone: '010-****-1234',
    role: UserRole.store,
  );
}

class _LoggingTransfer implements SessionTransfer {
  _LoggingTransfer(this.inner, this.log);

  final SessionTransfer inner;
  final List<String> log;

  @override
  ExportedSession? exportCurrent() => inner.exportCurrent();

  @override
  Future<bool> refreshCurrentIfNeeded() {
    log.add('refreshCurrent');
    return inner.refreshCurrentIfNeeded();
  }

  @override
  Future<String> prepare(String stored) {
    log.add('prepare');
    return inner.prepare(stored);
  }

  @override
  Future<void> activate(String prepared) {
    log.add('activate');
    return inner.activate(prepared);
  }
}

void main() {
  late _Env env;

  setUp(() => env = _Env());

  group('saveCurrent', () {
    test(
      'stores the current session with a masked phone and the role',
      () async {
        await env.switcher.saveCurrent();

        final account = (await env.accounts.list()).single;
        expect(account.userId, 'a');
        expect(account.maskedPhone, '010-****-9100');
        expect(account.role, UserRole.creator);
        expect(await env.accounts.sessionOf('a'), 'tok:a:a1');
      },
    );

    test(
      'stores the latest session every time the token is refreshed',
      () async {
        await env.switcher.saveCurrent();
        env.auth.setSession(const AuthSession(userId: 'a', accessToken: 'a2'));

        await env.switcher.saveCurrent();

        expect(await env.accounts.list(), hasLength(1));
        expect(await env.accounts.sessionOf('a'), 'tok:a:a2');
      },
    );

    test('does nothing while signed out', () async {
      env.auth.setSession(null);

      await env.switcher.saveCurrent();

      expect(await env.accounts.list(), isEmpty);
    });

    test('does not keep a phone for an account that has none', () async {
      env.auth.currentPhone = null;

      await env.switcher.saveCurrent();

      expect((await env.accounts.list()).single.maskedPhone, isNull);
    });

    test('a failing store does not throw', () async {
      final broken = _BrokenAccounts();
      final switcher = AccountSwitcher(
        accounts: broken,
        transfer: env.transfer,
        clock: env.clock,
        currentUserId: () => 'a',
        currentPhone: () => null,
        currentRole: () => null,
        unregisterPush: () async {},
        syncPush: () async {},
      );

      await switcher.saveCurrent();
    });
  });

  group('switchTo', () {
    test(
      'switches without signing out and keeps the leaving account saved',
      () async {
        await env.saveB();

        final result = await env.switcher.switchTo('b');

        expect(result, SwitchResult.switched);
        expect(env.auth.currentSession?.userId, 'b');
        // 로그아웃하지 않았다: 서버에서 세션이 끊기지 않는다.
        expect(env.auth.signOutCalls, 0);
        final ids = [for (final a in await env.accounts.list()) a.userId];
        expect(ids, unorderedEquals(['a', 'b']));
        expect(await env.accounts.sessionOf('a'), 'tok:a:a1');
      },
    );

    test('stores the leaving account before the session changes', () async {
      await env.saveB();

      await env.switcher.switchTo('b');

      expect(await env.accounts.sessionOf('a'), 'tok:a:a1');
      expect(env.fake.calls, ['refreshCurrent', 'prepare:b', 'activate:b']);
    });

    test(
      'unregisters push of the leaving account before activating the new one',
      () async {
        await env.saveB();

        await env.switcher.switchTo('b');

        expect(env.log, [
          'refreshCurrent',
          'prepare',
          'push.unregister',
          'activate',
        ]);
      },
    );

    test('keeps the refreshed session of the arriving account', () async {
      await env.saveB();

      await env.switcher.switchTo('b');

      // 갱신으로 리프레시 토큰이 돌았으므로 옛 값이 아니라 새 값이 목록에 있다.
      expect(await env.accounts.sessionOf('b'), isNot('tok:b:old'));
      expect(await env.accounts.sessionOf('b'), startsWith('tok:b:fresh'));
    });

    test(
      'the arriving account keeps its known role and shows its own phone',
      () async {
        await env.saveB();

        await env.switcher.switchTo('b');

        final b = (await env.accounts.list()).firstWhere(
          (a) => a.userId == 'b',
        );
        expect(b.maskedPhone, '010-****-1234');
        // 내 정보를 읽기 전에는 역할을 모르므로 옛 값을 지우지 않는다.
        expect(b.role, UserRole.store);
      },
    );

    test('is a no-op for the account already in use', () async {
      await env.switcher.saveCurrent();

      expect(await env.switcher.switchTo('a'), SwitchResult.alreadyCurrent);
      expect(env.fake.calls, isEmpty);
    });

    test('reports a missing account as needing a new login', () async {
      expect(await env.switcher.switchTo('ghost'), SwitchResult.reloginNeeded);
      expect(env.auth.currentSession?.userId, 'a');
    });

    test(
      'an ended session removes that account and stays on the current one',
      () async {
        await env.saveB();
        env.fake.prepareErrors['b'] = const SessionRestoreException(
          permanent: true,
        );

        final result = await env.switcher.switchTo('b');

        expect(result, SwitchResult.reloginNeeded);
        expect(env.auth.currentSession?.userId, 'a');
        expect(env.auth.signOutCalls, 0);
        expect(await env.accounts.sessionOf('b'), isNull);
        expect([for (final a in await env.accounts.list()) a.userId], ['a']);
        // 지금 계정의 푸시 등록은 건드리지 않았다.
        expect(env.log, isNot(contains('push.unregister')));
      },
    );

    test(
      'a network failure keeps the account and the current session',
      () async {
        await env.saveB();
        env.fake.prepareErrors['b'] = const SessionRestoreException(
          permanent: false,
        );

        final result = await env.switcher.switchTo('b');

        expect(result, SwitchResult.failed);
        expect(env.auth.currentSession?.userId, 'a');
        expect(await env.accounts.sessionOf('b'), 'tok:b:old');
        expect(env.log, isNot(contains('push.unregister')));
      },
    );

    test(
      'a failed activation removes the account and registers push again',
      () async {
        await env.saveB();
        env.fake.activateError = const SessionRestoreException(permanent: true);

        final result = await env.switcher.switchTo('b');

        expect(result, SwitchResult.reloginNeeded);
        expect(env.auth.currentSession?.userId, 'a');
        expect(await env.accounts.sessionOf('b'), isNull);
        expect(env.log, [
          'refreshCurrent',
          'prepare',
          'push.unregister',
          'activate',
          'push.sync',
        ]);
      },
    );

    test('ignores a second switch while one is running', () async {
      await env.saveB();

      final first = env.switcher.switchTo('b');
      final second = await env.switcher.switchTo('b');
      await first;

      expect(second, SwitchResult.busy);
      expect(env.fake.calls, ['refreshCurrent', 'prepare:b', 'activate:b']);
    });

    test('works from the sign-in screen without a current account', () async {
      await env.saveB();
      env.auth.setSession(null);

      final result = await env.switcher.switchTo('b');

      expect(result, SwitchResult.switched);
      expect(env.auth.currentSession?.userId, 'b');
      expect(env.log, isNot(contains('push.unregister')));
    });

    test('does not save the leaving account twice into the list', () async {
      await env.saveB();

      await env.switcher.switchTo('b');
      await env.switcher.switchTo('a');

      expect(await env.accounts.list(), hasLength(2));
      expect(env.auth.currentSession?.userId, 'a');
    });

    test('keeps at most five accounts when switching adds one', () async {
      for (var i = 1; i <= 5; i++) {
        await env.accounts.upsert(
          userId: 'x$i',
          session: FakeSessionTransfer.sessionOf('x$i'),
          now: env.clock.now().subtract(Duration(days: 10 - i)),
        );
      }
      // 이미 5개(x1~x5)인 목록에 지금 계정 a가 더해져 6개가 되면 가장 오래된 x1이 빠진다.
      await env.saveB();

      await env.switcher.switchTo('b');

      final ids = [for (final a in await env.accounts.list()) a.userId];
      expect(ids, hasLength(5));
      expect(ids, containsAll(['a', 'b']));
      expect(ids, isNot(contains('x1')));
    });
  });

  group('leaving account', () {
    test(
      'a refresh of the leaving account during the switch is saved',
      () async {
        await env.saveB();
        // 푸시 해제를 기다리는 사이 떠나는 계정 a의 토큰이 갱신되고, 자동 저장(세션 변화 구독)이 불린다.
        env.duringUnregister = () async {
          env.auth.setSession(
            const AuthSession(userId: 'a', accessToken: 'a-refreshed'),
          );
          await env.switcher.saveCurrent();
        };

        await env.switcher.switchTo('b');

        expect(await env.accounts.sessionOf('a'), 'tok:a:a-refreshed');
      },
    );

    test(
      'a refresh that raised no event is still caught right before activating',
      () async {
        await env.saveB();
        env.duringUnregister = () async => env.auth.setSession(
          const AuthSession(userId: 'a', accessToken: 'a-silent'),
        );

        await env.switcher.switchTo('b');

        expect(await env.accounts.sessionOf('a'), 'tok:a:a-silent');
      },
    );

    test(
      'a token about to expire is refreshed before the leaving session is saved',
      () async {
        await env.saveB();
        env.fake.refreshCurrentTo = 'a-early';

        await env.switcher.switchTo('b');

        expect(env.log.first, 'refreshCurrent');
        expect(await env.accounts.sessionOf('a'), 'tok:a:a-early');
      },
    );

    test(
      'a failed early refresh stops the switch as a transient failure',
      () async {
        await env.saveB();
        env.fake.refreshCurrentFails = true;

        final result = await env.switcher.switchTo('b');

        expect(result, SwitchResult.failed);
        // 지금 계정 그대로이고, 가려던 계정도 지워지지 않으며, 아무것도 바뀌지 않았다.
        expect(env.auth.currentSession?.userId, 'a');
        expect(await env.accounts.sessionOf('b'), 'tok:b:old');
        expect(env.log, ['refreshCurrent']);
        expect(env.auth.signOutCalls, 0);
      },
    );

    test('saveCurrent is not skipped while a switch runs', () async {
      await env.saveB();
      env.duringUnregister = () async {
        env.auth.setSession(
          const AuthSession(userId: 'a', accessToken: 'a-mid'),
        );
        await env.switcher.saveCurrent();
        expect(await env.accounts.sessionOf('a'), 'tok:a:a-mid');
      };

      await env.switcher.switchTo('b');
    });
  });

  group('adding another account', () {
    test('unregisters push of the current account and saves it', () async {
      await env.switcher.prepareToAdd();

      expect(env.log, ['push.unregister']);
      expect(await env.accounts.sessionOf('a'), 'tok:a:a1');
      expect(env.auth.signOutCalls, 0);
    });

    test('backing out puts the push registration back', () async {
      await env.switcher.prepareToAdd();

      await env.switcher.resumeAfterAdd('a');

      expect(env.log, ['push.unregister', 'push.sync']);
    });

    test(
      'signing in as another account leaves the push to that account',
      () async {
        await env.switcher.prepareToAdd();
        env.auth.setSession(const AuthSession(userId: 'c', accessToken: 'c1'));

        await env.switcher.resumeAfterAdd('a');

        expect(env.log, ['push.unregister']);
      },
    );

    test('a failing push unregister does not stop it', () async {
      env.duringUnregister = () async => throw StateError('offline');

      await env.switcher.prepareToAdd();

      expect(await env.accounts.sessionOf('a'), 'tok:a:a1');
    });
  });

  group('forget', () {
    test('removes only that account', () async {
      await env.switcher.saveCurrent();
      await env.saveB();

      await env.switcher.forget('a');

      expect([for (final a in await env.accounts.list()) a.userId], ['b']);
    });

    test('ignores a null user id', () async {
      await env.switcher.saveCurrent();

      await env.switcher.forget(null);

      expect(await env.accounts.list(), hasLength(1));
    });

    test('a failing store does not throw', () async {
      final switcher = AccountSwitcher(
        accounts: _BrokenAccounts(),
        transfer: env.transfer,
        clock: env.clock,
        currentUserId: () => 'a',
        currentPhone: () => null,
        currentRole: () => null,
        unregisterPush: () async {},
        syncPush: () async {},
      );

      await switcher.forget('a');
    });
  });

  group('logging', () {
    test('never prints a session or token', () async {
      final printed = <String>[];
      final original = debugPrint;
      debugPrint = (message, {wrapWidth}) => printed.add(message ?? '');
      addTearDown(() => debugPrint = original);
      await env.saveB();
      env.fake.prepareErrors['b'] = const SessionRestoreException(
        permanent: false,
      );

      await env.switcher.switchTo('b');
      await env.switcher.forget('b');
      await AccountSwitcher(
        accounts: _BrokenAccounts(),
        transfer: env.transfer,
        clock: env.clock,
        currentUserId: () => 'a',
        currentPhone: () => null,
        currentRole: () => null,
        unregisterPush: () async {},
        syncPush: () async {},
      ).saveCurrent();

      expect(printed.join('\n'), isNot(contains('tok:')));
      expect(env.transfer.exportCurrent().toString(), isNot(contains('tok:')));
    });
  });
}

class _BrokenAccounts extends InMemorySavedAccountsRepository {
  @override
  Future<void> upsert({
    required String userId,
    required String session,
    required DateTime now,
    String? maskedPhone,
    UserRole? role,
  }) async => throw StateError('tok:$userId:leaked-if-printed');

  @override
  Future<void> remove(String userId) async =>
      throw StateError('tok:$userId:leaked-if-printed');
}

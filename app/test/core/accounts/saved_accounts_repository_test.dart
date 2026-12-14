import 'dart:convert';

import 'package:cora/core/accounts/saved_accounts_repository.dart';
import 'package:cora/features/auth/data/first_run_marker.dart';
import 'package:cora/features/auth/data/secure_saved_accounts_repository.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_secure_key_value_store.dart';

final _t0 = DateTime.utc(2026, 12, 14, 9);

DateTime _at(int minutes) => _t0.add(Duration(minutes: minutes));

/// 두 구현(메모리, 보안 저장소)이 같은 규칙을 지키는지 같은 시험으로 본다.
void _rules(
  String name,
  SavedAccountsRepository Function(FakeSecureKeyValueStore store) create,
) {
  group(name, () {
    late FakeSecureKeyValueStore store;
    late SavedAccountsRepository repo;

    setUp(() {
      store = FakeSecureKeyValueStore();
      repo = create(store);
    });

    test('saves an account with its masked phone and role', () async {
      await repo.upsert(
        userId: 'u1',
        session: 'tok:u1:a',
        now: _at(0),
        maskedPhone: '010-****-9100',
        role: UserRole.store,
      );

      final list = await repo.list();
      expect(list, hasLength(1));
      expect(list.single.userId, 'u1');
      expect(list.single.maskedPhone, '010-****-9100');
      expect(list.single.role, UserRole.store);
      expect(await repo.sessionOf('u1'), 'tok:u1:a');
    });

    test('replaces the session of the same user without a duplicate', () async {
      await repo.upsert(userId: 'u1', session: 'tok:u1:a', now: _at(0));
      await repo.upsert(userId: 'u1', session: 'tok:u1:b', now: _at(5));

      expect(await repo.list(), hasLength(1));
      expect(await repo.sessionOf('u1'), 'tok:u1:b');
    });

    test(
      'keeps the known role and phone when a later save lacks them',
      () async {
        await repo.upsert(
          userId: 'u1',
          session: 'tok:u1:a',
          now: _at(0),
          maskedPhone: '010-****-9100',
          role: UserRole.creator,
        );
        // 로그인 직후에는 내 정보를 아직 못 읽어 역할을 모른다.
        await repo.upsert(userId: 'u1', session: 'tok:u1:b', now: _at(1));

        final account = (await repo.list()).single;
        expect(account.role, UserRole.creator);
        expect(account.maskedPhone, '010-****-9100');
      },
    );

    test('updates the role when it changes', () async {
      await repo.upsert(
        userId: 'u1',
        session: 's',
        now: _at(0),
        role: UserRole.creator,
      );
      await repo.upsert(
        userId: 'u1',
        session: 's',
        now: _at(1),
        role: UserRole.store,
      );

      expect((await repo.list()).single.role, UserRole.store);
    });

    test(
      'keeps at most five accounts and drops the least recently used',
      () async {
        for (var i = 1; i <= 5; i++) {
          await repo.upsert(userId: 'u$i', session: 's$i', now: _at(i));
        }
        // u1을 다시 쓰면 u2가 가장 오래 안 쓴 계정이 된다.
        await repo.upsert(userId: 'u1', session: 's1b', now: _at(10));
        await repo.upsert(userId: 'u6', session: 's6', now: _at(11));

        final ids = [for (final a in await repo.list()) a.userId];
        expect(ids, hasLength(5));
        expect(ids, isNot(contains('u2')));
        expect(ids, containsAll(['u1', 'u3', 'u4', 'u5', 'u6']));
      },
    );

    test('never drops the account that was just saved', () async {
      for (var i = 1; i <= 5; i++) {
        await repo.upsert(userId: 'u$i', session: 's$i', now: _at(10 + i));
      }
      // 시계가 거꾸로 가도(가장 오래된 시각) 방금 저장한 계정은 남는다.
      await repo.upsert(userId: 'u6', session: 's6', now: _at(0));

      final ids = [for (final a in await repo.list()) a.userId];
      expect(ids, contains('u6'));
      expect(ids, hasLength(5));
    });

    test('removes only the given account', () async {
      await repo.upsert(userId: 'u1', session: 's1', now: _at(0));
      await repo.upsert(userId: 'u2', session: 's2', now: _at(1));

      await repo.remove('u1');

      expect([for (final a in await repo.list()) a.userId], ['u2']);
      expect(await repo.sessionOf('u1'), isNull);
      expect(await repo.sessionOf('u2'), 's2');
    });

    test('removing an unknown account does nothing', () async {
      await repo.upsert(userId: 'u1', session: 's1', now: _at(0));

      await repo.remove('nobody');

      expect(await repo.list(), hasLength(1));
    });

    test('clear removes every account', () async {
      await repo.upsert(userId: 'u1', session: 's1', now: _at(0));
      await repo.upsert(userId: 'u2', session: 's2', now: _at(1));

      await repo.clear();

      expect(await repo.list(), isEmpty);
    });

    test('concurrent saves do not overwrite each other', () async {
      await Future.wait([
        for (var i = 1; i <= 4; i++)
          repo.upsert(userId: 'u$i', session: 's$i', now: _at(i)),
      ]);

      expect(await repo.list(), hasLength(4));
    });

    test('the summary and string forms never carry the session', () async {
      await repo.upsert(userId: 'u1', session: 'tok:u1:secret', now: _at(0));

      final account = (await repo.list()).single;
      expect(account.toString(), isNot(contains('secret')));
      expect(account.toString(), isNot(contains('tok:')));
    });
  });
}

void main() {
  _rules('InMemorySavedAccountsRepository', (_) {
    return InMemorySavedAccountsRepository();
  });
  _rules('SecureSavedAccountsRepository', SecureSavedAccountsRepository.new);

  group('SecureSavedAccountsRepository storage', () {
    late FakeSecureKeyValueStore store;
    late SecureSavedAccountsRepository repo;

    setUp(() {
      store = FakeSecureKeyValueStore();
      repo = SecureSavedAccountsRepository(store);
    });

    test('keeps the whole list in a single keychain entry', () async {
      await repo.upsert(userId: 'u1', session: 'tok:u1:a', now: _at(0));
      await repo.upsert(userId: 'u2', session: 'tok:u2:a', now: _at(1));

      expect(store.values.keys, [SecureSavedAccountsRepository.storageKey]);
      final json =
          jsonDecode(store.values[SecureSavedAccountsRepository.storageKey]!)
              as Map<String, dynamic>;
      expect(json['accounts'], hasLength(2));
    });

    test('removing the last account deletes the keychain entry', () async {
      await repo.upsert(userId: 'u1', session: 's', now: _at(0));

      await repo.remove('u1');

      expect(store.values, isEmpty);
    });

    test(
      'a corrupted entry reads as empty and is replaced by the next save',
      () async {
        store.values[SecureSavedAccountsRepository.storageKey] = '{not json';

        expect(await repo.list(), isEmpty);
        await repo.upsert(userId: 'u1', session: 's', now: _at(0));

        expect(await repo.list(), hasLength(1));
      },
    );

    test(
      'an unreadable keychain lists nothing and never overwrites the stored accounts',
      () async {
        await repo.upsert(userId: 'u1', session: 'tok:u1:a', now: _at(0));
        final before = store.values[SecureSavedAccountsRepository.storageKey];
        store.readError = StateError('keychain locked');

        expect(await repo.list(), isEmpty);
        expect(await repo.sessionOf('u1'), isNull);
        await expectLater(
          repo.upsert(userId: 'u2', session: 's', now: _at(1)),
          throwsStateError,
        );

        store.readError = null;
        expect(store.values[SecureSavedAccountsRepository.storageKey], before);
        expect(await repo.list(), hasLength(1));
      },
    );

    test('the first-run cleanup also clears the saved accounts', () async {
      await repo.upsert(userId: 'u1', session: 'tok:u1:a', now: _at(0));
      store.values['sb-proj-auth-token'] = '{"access_token":"a"}';
      final marker = _FirstRun();

      await clearSessionOnFirstRun(
        marker: marker,
        store: store,
        keys: firstRunClearedKeys(sessionKey: 'sb-proj-auth-token'),
      );

      expect(store.values, isEmpty);
      expect(await repo.list(), isEmpty);
    });
  });
}

class _FirstRun implements FirstRunMarker {
  @override
  Future<bool> isFirstRun() async => true;

  @override
  Future<void> markRan() async {}
}

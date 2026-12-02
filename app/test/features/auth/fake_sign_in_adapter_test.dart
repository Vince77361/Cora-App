import 'package:cora/features/auth/data/fake_sign_in_adapter.dart';
import 'package:cora/features/auth/domain/auth_repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show User;

void main() {
  late List<({String email, String password})> signIns;
  late FakeSignInAdapter adapter;

  setUp(() {
    signIns = [];
    adapter = FakeSignInAdapter(
      signInDevAccount: ({required email, required password}) async {
        signIns.add((email: email, password: password));
      },
    );
  });

  Matcher invalidCode() => throwsA(
    isA<AuthFailure>().having(
      (e) => e.kind,
      'kind',
      AuthFailureKind.invalidCode,
    ),
  );

  test('the fixed dev code is 000000', () {
    expect(FakeSignInAdapter.devCode, '000000');
  });

  test('requesting a code sends nothing and signs nobody in', () async {
    await adapter.requestPhoneCode('01000000001');

    expect(signIns, isEmpty);
  });

  test('only the fixed code passes for a phone number', () async {
    await expectLater(
      adapter.verifyPhoneCode(phoneDigits: '01000000001', code: '123456'),
      invalidCode(),
    );
    await expectLater(
      adapter.verifyPhoneCode(phoneDigits: '01000000001', code: ''),
      invalidCode(),
    );
    expect(signIns, isEmpty);

    await adapter.verifyPhoneCode(
      phoneDigits: '01000000001',
      code: FakeSignInAdapter.devCode,
    );

    expect(signIns, hasLength(1));
  });

  test(
    'the same phone number always signs in to the same dev account',
    () async {
      for (var i = 0; i < 2; i++) {
        await adapter.verifyPhoneCode(
          phoneDigits: '01000000001',
          code: FakeSignInAdapter.devCode,
        );
      }
      await adapter.verifyPhoneCode(
        phoneDigits: '01000000002',
        code: FakeSignInAdapter.devCode,
      );

      expect(signIns[0], signIns[1]);
      expect(signIns[2].email, isNot(signIns[0].email));
      expect(signIns[2].password, isNot(signIns[0].password));
    },
  );

  test('dev accounts use the reserved dev email domain', () async {
    await adapter.verifyPhoneCode(
      phoneDigits: '01000000001',
      code: FakeSignInAdapter.devCode,
    );
    await adapter.signInWithKakao();
    await adapter.signInWithNaver();

    for (final signIn in signIns) {
      expect(signIn.email, endsWith('@${FakeSignInAdapter.devEmailDomain}'));
      expect(signIn.password.length, greaterThanOrEqualTo(6));
      expect(signIn.password, isNot(signIn.email));
    }
    expect(signIns[0].email, contains('01000000001'));
  });

  test('kakao and naver are fixed, different dev accounts', () async {
    await adapter.signInWithKakao();
    await adapter.signInWithKakao();
    await adapter.signInWithNaver();

    expect(signIns[0], signIns[1]);
    expect(signIns[0].email, startsWith('kakao@'));
    expect(signIns[2].email, startsWith('naver@'));
    expect(signIns[2].email, isNot(signIns[0].email));
  });

  test('only the dev band 010-0000-XXXX is accepted', () async {
    for (final phone in [
      '',
      '0100000000',
      '010000000011',
      '01012342841',
      '01000010000',
      '01100000001',
      '0100000abcd',
      'abc',
    ]) {
      await expectLater(
        adapter.verifyPhoneCode(
          phoneDigits: phone,
          code: FakeSignInAdapter.devCode,
        ),
        // 인증번호가 틀린 것이 아니므로 invalidCode가 아니라 번호 형식 실패다.
        throwsA(
          isA<AuthFailure>()
              .having((e) => e.kind, 'kind', AuthFailureKind.unknown)
              .having((e) => e.code, 'code', 'invalid_phone'),
        ),
        reason: phone,
      );
    }
    expect(signIns, isEmpty);
  });

  test('the seeded dev numbers are accepted', () async {
    for (final phone in ['01000000001', '01000000002', '01000000003']) {
      await adapter.verifyPhoneCode(
        phoneDigits: phone,
        code: FakeSignInAdapter.devCode,
      );
    }
    expect(signIns, hasLength(3));
  });

  User userWithEmail(String? email, {String id = 'user-1'}) => User(
    id: id,
    appMetadata: const {},
    userMetadata: const {},
    aud: 'authenticated',
    createdAt: '2026-12-02T00:00:00Z',
    email: email,
  );

  Matcher failure(String code) => throwsA(
    isA<AuthFailure>()
        .having((e) => e.kind, 'kind', AuthFailureKind.unknown)
        .having((e) => e.code, 'code', code),
  );

  group('phone change', () {
    test('fake adapter reads the phone from the dev account email', () {
      final user = userWithEmail('phone-01000000003@example.com');

      expect(adapter.phoneOf(user), '01000000003');
    });

    test('kakao and naver dev accounts have no phone', () {
      expect(adapter.phoneOf(userWithEmail('kakao@example.com')), isNull);
      expect(adapter.phoneOf(userWithEmail('naver@example.com')), isNull);
      expect(adapter.phoneOf(userWithEmail(null)), isNull);
    });

    test('fake adapter changes the phone only after 000000', () async {
      final user = userWithEmail('phone-01000000003@example.com');

      await adapter.requestPhoneChange(user, '01000000013');
      await expectLater(
        adapter.confirmPhoneChange(
          user,
          phoneDigits: '01000000013',
          code: '123456',
        ),
        invalidCode(),
      );
      expect(adapter.phoneOf(user), '01000000003');

      await adapter.confirmPhoneChange(
        user,
        phoneDigits: '01000000013',
        code: FakeSignInAdapter.devCode,
      );

      expect(adapter.phoneOf(user), '01000000013');
      // 개발 계정 이메일은 바꾸지 않아서 시드 계정과 섞이지 않는다.
      expect(user.email, 'phone-01000000003@example.com');
      expect(signIns, isEmpty);
    });

    test('the changed phone also works for a kakao dev account', () async {
      final user = userWithEmail('kakao@example.com');

      await adapter.confirmPhoneChange(
        user,
        phoneDigits: '01000000021',
        code: FakeSignInAdapter.devCode,
      );

      expect(adapter.phoneOf(user), '01000000021');
    });

    test('a changed phone belongs to that user only', () async {
      final a = userWithEmail('phone-01000000001@example.com', id: 'a');
      final b = userWithEmail('phone-01000000002@example.com', id: 'b');

      await adapter.confirmPhoneChange(
        a,
        phoneDigits: '01000000011',
        code: FakeSignInAdapter.devCode,
      );

      expect(adapter.phoneOf(a), '01000000011');
      expect(adapter.phoneOf(b), '01000000002');
    });

    test('fake adapter rejects numbers outside 010-0000-XXXX', () async {
      final user = userWithEmail('phone-01000000003@example.com');

      for (final phone in ['', '01012342841', '0100000000', '0100001abcd']) {
        await expectLater(
          adapter.requestPhoneChange(user, phone),
          failure('invalid_phone'),
          reason: phone,
        );
        await expectLater(
          adapter.confirmPhoneChange(
            user,
            phoneDigits: phone,
            code: FakeSignInAdapter.devCode,
          ),
          failure('invalid_phone'),
          reason: phone,
        );
      }
      expect(adapter.phoneOf(user), '01000000003');
    });

    test('fake adapter rejects the current number', () async {
      final user = userWithEmail('phone-01000000003@example.com');

      await expectLater(
        adapter.requestPhoneChange(user, '01000000003'),
        failure('same_phone'),
      );
      await expectLater(
        adapter.confirmPhoneChange(
          user,
          phoneDigits: '01000000003',
          code: FakeSignInAdapter.devCode,
        ),
        failure('same_phone'),
      );
    });

    test('after a change the old number is allowed again', () async {
      final user = userWithEmail('phone-01000000003@example.com');
      await adapter.confirmPhoneChange(
        user,
        phoneDigits: '01000000013',
        code: FakeSignInAdapter.devCode,
      );

      await adapter.requestPhoneChange(user, '01000000003');
      await expectLater(
        adapter.requestPhoneChange(user, '01000000013'),
        failure('same_phone'),
      );
    });
  });
}

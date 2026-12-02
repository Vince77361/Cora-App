import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/auth/domain/auth_repository.dart';
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/auth/presentation/pages/phone_verify_page.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../onboarding/fake_me_repository.dart';
import '../../support/pump_cora_app.dart';
import 'fake_auth_repository.dart';

const _current = '01000000003';
const _next = '01000000013';

/// 010은 미리 채워져 있어 사용자가 누르는 것은 뒤 8자리다.
const _nextRest = '00000013';
const _currentRest = '00000003';

late FakeAuthRepository _auth;

Finder _key(String label) => find.descendant(
  of: find.byKey(PhoneVerifyPage.keypadKey),
  matching: find.text(label),
);

Future<void> _press(WidgetTester tester, String digits) async {
  for (final digit in digits.split('')) {
    await tester.tap(_key(digit));
    await tester.pump();
  }
  await tester.pumpAndSettle();
}

/// 로그인한 사장님 위에 `/settings/phone`을 밀어 열고, 닫힐 때의 결과를 돌려줄 Future를 준다.
Future<Future<bool?>> _openChange(WidgetTester tester) async {
  usePhone(tester);
  _auth = FakeAuthRepository(
    session: FakeAuthRepository.signedInSession,
    currentPhone: _current,
  );
  await pumpCoraApp(
    tester,
    auth: _auth,
    me: FakeMeRepository(role: UserRole.store),
  );
  final result = routerOf(tester).push<bool>(AppRoutes.settingsPhone);
  await tester.pumpAndSettle();
  expect(find.byType(PhoneVerifyPage), findsOneWidget);
  return result;
}

void main() {
  testWidgets('E2 in change mode pops back with true after the code', (
    tester,
  ) async {
    final result = await _openChange(tester);
    bool? popped;
    unawaited(result.then((value) => popped = value));

    await _press(tester, _nextRest);
    expect(_auth.phoneChangeRequests, [_next]);
    // 로그인 때와 같은 화면 문구다.
    expect(find.text('010-****-0013로 보냈어요.'), findsOneWidget);
    expect(find.text('남은 시간 3:00'), findsOneWidget);
    expect(_auth.phoneCodeRequests, isEmpty);

    await _press(tester, FakeAuthRepository.acceptedCode);
    await tester.tap(find.text('확인'));
    await tester.pumpAndSettle();

    expect(_auth.phoneChangeAttempts, [
      (_next, FakeAuthRepository.acceptedCode),
    ]);
    expect(_auth.verifyAttempts, isEmpty);
    expect(_auth.currentPhone, _next);
    expect(find.byType(PhoneVerifyPage), findsNothing);
    expect(popped, isTrue);
  });

  testWidgets('E2 in change mode shows the same-number notice', (tester) async {
    await _openChange(tester);

    await _press(tester, _currentRest);

    expect(_auth.phoneChangeRequests, [_current]);
    expect(find.text('지금 쓰는 번호예요.'), findsOneWidget);
    expect(find.textContaining('보냈어요'), findsNothing);
    expect(find.byType(PhoneVerifyPage), findsOneWidget);

    // 잠깐 보여 준 뒤 사라지고, 번호를 고쳐 다시 보낼 수 있다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('지금 쓰는 번호예요.'), findsNothing);
    await tester.tap(_labeled('지우기'));
    await tester.pump();
    await _press(tester, '4');
    expect(_auth.phoneChangeRequests, [_current, '01000000004']);
    expect(find.text('010-****-0004로 보냈어요.'), findsOneWidget);
  });

  testWidgets('E2 in change mode shows the wrong-code notice and stays', (
    tester,
  ) async {
    await _openChange(tester);
    await _press(tester, _nextRest);
    await _press(tester, '123456');

    await tester.tap(find.text('확인'));
    await tester.pumpAndSettle();

    expect(find.byType(PhoneVerifyPage), findsOneWidget);
    expect(find.text('인증번호가 맞지 않아요.'), findsOneWidget);
    expect(_auth.currentPhone, _current);
  });

  testWidgets('E2 in change mode shows the usual notice for other failures', (
    tester,
  ) async {
    await _openChange(tester);
    _auth.phoneChangeError = const AuthFailure.network();

    await _press(tester, _nextRest);

    expect(find.text('잠시 후 다시 시도해 주세요.'), findsOneWidget);
    expect(find.textContaining('보냈어요'), findsNothing);
  });

  testWidgets('the back arrow in change mode closes without a result', (
    tester,
  ) async {
    final result = await _openChange(tester);
    bool? popped = true;
    unawaited(result.then((value) => popped = value));

    await tester.tap(find.byKey(PhoneVerifyPage.backKey));
    await tester.pumpAndSettle();

    expect(find.byType(PhoneVerifyPage), findsNothing);
    expect(popped, isNull);
  });

  testWidgets('/settings/phone needs a session', (tester) async {
    usePhone(tester);
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    routerOf(tester).go(AppRoutes.settingsPhone);
    await tester.pumpAndSettle();

    expect(find.byType(LoginPage), findsOneWidget);
    expect(find.byType(PhoneVerifyPage), findsNothing);
  });
}

Finder _labeled(String label) => find.byWidgetPredicate(
  (widget) => widget is Semantics && widget.properties.label == label,
);

import 'package:cora/core/browser/in_app_browser.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/account_deletion/domain/account_deletion_repository.dart';
import 'package:cora/features/account_deletion/presentation/pages/account_deletion_page.dart';
import 'package:cora/features/account_deletion/presentation/widgets/withdraw_link.dart';
import 'package:cora/features/consent/domain/consent_repository.dart';
import 'package:cora/features/consent/presentation/pages/consent_page.dart';
import 'package:cora/features/onboarding/domain/me.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/onboarding/presentation/pages/role_select_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_in_app_browser.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../account_deletion/fake_account_deletion_repository.dart';
import '../store_browse/creator_app_harness.dart' show topPath;
import '../auth/fake_auth_repository.dart';
import '../onboarding/fake_me_repository.dart';
import 'fake_consent_repository.dart';

FakeAuthRepository _signedIn() =>
    FakeAuthRepository(session: FakeAuthRepository.signedInSession);

/// 약관 버전이 바뀐 사용자. 만 14세 확인은 예전에 했으므로 묻지 않는다.
FakeMeRepository _versionChanged({bool age = false, UserRole? role}) =>
    FakeMeRepository(
      role: role,
      consentRequired: true,
      consentReason: ConsentReason.versionChanged,
      ageConfirmationRequired: age,
    );

FakeMeRepository _first({required bool age}) => FakeMeRepository(
  consentRequired: true,
  consentReason: ConsentReason.first,
  ageConfirmationRequired: age,
);

bool _startEnabled(WidgetTester tester) =>
    tester
        .widget<CoraPrimaryButton>(find.byKey(ConsentPage.startKey))
        .onPressed !=
    null;

Future<void> _check(WidgetTester tester, Key row) async {
  await tester.ensureVisible(find.byKey(row));
  await tester.pumpAndSettle();
  // 줄 가운데는 글자 사이의 빈 곳일 수 있어 항목 이름 글자를 누른다.
  await tester.tap(
    find.descendant(of: find.byKey(row), matching: find.byType(Text)).first,
  );
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the consent screen when the terms version has changed', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: _signedIn(), me: _versionChanged());

    expect(currentPath(tester), AppRoutes.consent);
    expect(find.text('약관이 바뀌었어요'), findsOneWidget);
    expect(find.text('이용약관 (필수)'), findsOneWidget);
    expect(find.text('개인정보 처리방침 (필수)'), findsOneWidget);
    // 이미 확인한 나이는 다시 묻지 않는다.
    expect(find.text('만 14세 이상이에요 (필수)'), findsNothing);
    expect(find.text('보기'), findsNWidgets(2));
    expect(find.text('동의하고 시작하기'), findsOneWidget);
  });

  testWidgets('asks the age only when the server still needs it', (
    tester,
  ) async {
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: _versionChanged(age: true),
    );

    expect(find.text('만 14세 이상이에요 (필수)'), findsOneWidget);
    // 나이 줄에는 문서가 없으므로 보기가 없다.
    expect(find.text('보기'), findsNWidgets(2));
  });

  testWidgets(
    'enables the start button only when every required item is checked',
    (tester) async {
      await pumpCoraApp(
        tester,
        auth: _signedIn(),
        me: _versionChanged(age: true),
      );

      expect(_startEnabled(tester), isFalse);
      await _check(tester, ConsentPage.termsRowKey);
      expect(_startEnabled(tester), isFalse);
      await _check(tester, ConsentPage.privacyRowKey);
      expect(_startEnabled(tester), isFalse);
      await _check(tester, ConsentPage.ageRowKey);
      expect(_startEnabled(tester), isTrue);
      // 하나를 풀면 다시 꺼진다.
      await _check(tester, ConsentPage.termsRowKey);
      expect(_startEnabled(tester), isFalse);
    },
  );

  testWidgets(
    'needs only terms and privacy when the age is already confirmed',
    (tester) async {
      await pumpCoraApp(tester, auth: _signedIn(), me: _versionChanged());

      await _check(tester, ConsentPage.termsRowKey);
      await _check(tester, ConsentPage.privacyRowKey);

      expect(_startEnabled(tester), isTrue);
    },
  );

  testWidgets(
    'records the consent from the screen and moves on to role selection',
    (tester) async {
      final me = _versionChanged();
      await pumpCoraApp(tester, auth: _signedIn(), me: me);
      final repo =
          containerOf(tester).read(consentRepositoryProvider)
              as FakeConsentRepository;

      await _check(tester, ConsentPage.termsRowKey);
      await _check(tester, ConsentPage.privacyRowKey);
      await tester.tap(find.byKey(ConsentPage.startKey));
      await tester.pumpAndSettle();

      final sent = repo.recorded.single;
      expect(sent.via, ConsentVia.consentScreen);
      expect(sent.ageOver14, isFalse);
      expect(sent.termsVersion, 'terms-1');
      expect(find.byType(RoleSelectPage), findsOneWidget);
      expect(currentPath(tester), AppRoutes.role);
    },
  );

  testWidgets('opens the legal documents from the view links', (tester) async {
    final browser = FakeInAppBrowser();
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: _versionChanged(),
      overrides: [inAppBrowserProvider.overrideWithValue(browser)],
    );

    final views = find.text('보기');
    await tester.tap(views.at(0));
    await tester.pumpAndSettle();
    await tester.tap(views.at(1));
    await tester.pumpAndSettle();

    expect(browser.opened.map((u) => u.fragment), ['terms', 'privacy']);
    // 보기를 눌렀다고 체크가 되지는 않는다.
    expect(_startEnabled(tester), isFalse);
  });

  testWidgets('toasts a failure and keeps the checks when saving fails', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: _signedIn(), me: _versionChanged());
    final repo =
        containerOf(tester).read(consentRepositoryProvider)
            as FakeConsentRepository;
    repo.failures.add(const ConsentFailure());

    await _check(tester, ConsentPage.termsRowKey);
    await _check(tester, ConsentPage.privacyRowKey);
    await tester.tap(find.byKey(ConsentPage.startKey));
    await tester.pumpAndSettle();

    // 문구는 토스트로만 뜬다. 시작 단추 위 본문에는 남지 않는다.
    expect(find.text('동의를 저장하지 못했어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(ConsentPage),
        matching: find.text('동의를 저장하지 못했어요.'),
      ),
      findsNothing,
    );
    expect(currentPath(tester), AppRoutes.consent);
    expect(_startEnabled(tester), isTrue);

    // 토스트가 사라진 뒤 같은 실패가 연달아 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('동의를 저장하지 못했어요.'), findsNothing);
    repo.failures.add(const ConsentFailure());
    await tester.tap(find.byKey(ConsentPage.startKey));
    await tester.pumpAndSettle();
    expect(find.text('동의를 저장하지 못했어요.'), findsOneWidget);

    await tester.pump(const Duration(seconds: 4));
    await tester.tap(find.byKey(ConsentPage.startKey));
    await tester.pumpAndSettle();
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets('lets the user sign out instead of agreeing', (tester) async {
    final auth = _signedIn();
    await pumpCoraApp(tester, auth: auth, me: _versionChanged());

    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    expect(currentPath(tester), AppRoutes.login);
  });

  testWidgets('offers a sign-out on the age confirmation screen', (
    tester,
  ) async {
    final auth = _signedIn();
    await pumpCoraApp(tester, auth: auth, me: _first(age: true));
    final repo =
        containerOf(tester).read(consentRepositoryProvider)
            as FakeConsentRepository;
    expect(currentPath(tester), AppRoutes.consent);

    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    expect(currentPath(tester), AppRoutes.login);
    // 나가기만 했을 뿐 동의는 기록하지 않는다.
    expect(repo.calls, 0);
  });

  testWidgets('offers withdrawal on the consent screen and withdraws', (
    tester,
  ) async {
    final auth = _signedIn();
    await pumpCoraApp(tester, auth: auth, me: _versionChanged());
    final repo =
        containerOf(tester).read(accountDeletionRepositoryProvider)
            as FakeAccountDeletionRepository;

    // 로그아웃 아래에 설정과 같은 문구의 줄이 있다.
    expect(find.byKey(WithdrawLink.linkKey), findsOneWidget);
    expect(find.text('회원 탈퇴'), findsOneWidget);
    expect(
      tester.getTopLeft(find.byKey(WithdrawLink.linkKey)).dy,
      greaterThan(tester.getBottomLeft(find.text('로그아웃')).dy),
    );

    await tester.tap(find.byKey(WithdrawLink.linkKey));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.accountDeletion);
    expect(find.byType(AccountDeletionPage), findsOneWidget);
    // 탈퇴 확인에 들어갔을 뿐 동의는 기록하지 않았다.
    final consent =
        containerOf(tester).read(consentRepositoryProvider)
            as FakeConsentRepository;
    expect(consent.calls, 0);

    await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
    await tester.pumpAndSettle();
    expect(repo.requests, 1);
    expect(currentPath(tester), AppRoutes.login);
  });

  testWidgets('goes back to the consent screen when withdrawal is cancelled', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: _signedIn(), me: _versionChanged());

    await tester.tap(find.byKey(WithdrawLink.linkKey));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(AccountDeletionPage.cancelKey));
    await tester.pumpAndSettle();

    expect(currentPath(tester), AppRoutes.consent);
    expect(find.text('약관이 바뀌었어요'), findsOneWidget);
  });

  testWidgets('offers withdrawal on the age confirmation screen too', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: _signedIn(), me: _first(age: true));

    expect(find.byKey(ConsentPage.ageConfirmKey), findsOneWidget);
    expect(find.byKey(WithdrawLink.linkKey), findsOneWidget);
    await tester.tap(find.byKey(WithdrawLink.linkKey));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.accountDeletion);
  });

  testWidgets(
    'shows only the age line and a confirm button on the first login that needs it',
    (tester) async {
      await pumpCoraApp(tester, auth: _signedIn(), me: _first(age: true));
      final repo =
          containerOf(tester).read(consentRepositoryProvider)
              as FakeConsentRepository;

      expect(currentPath(tester), AppRoutes.consent);
      expect(find.text('만 14세 이상이에요'), findsOneWidget);
      expect(find.text('약관이 바뀌었어요'), findsNothing);
      expect(find.text('이용약관 (필수)'), findsNothing);
      // 확인 전에는 아무것도 기록하지 않는다.
      expect(repo.calls, 0);

      await tester.tap(find.byKey(ConsentPage.ageConfirmKey));
      await tester.pumpAndSettle();

      final sent = repo.recorded.single;
      expect(sent.via, ConsentVia.signInNotice);
      expect(sent.ageOver14, isTrue);
      expect(currentPath(tester), AppRoutes.role);
    },
  );

  testWidgets(
    'records the first consent without any screen when no age check is needed',
    (tester) async {
      await pumpCoraApp(tester, auth: _signedIn(), me: _first(age: false));
      final repo =
          containerOf(tester).read(consentRepositoryProvider)
              as FakeConsentRepository;

      // 사용자가 한 일 없이 기록되고 곧바로 역할 선택으로 간다.
      expect(repo.recorded.single.via, ConsentVia.signInNotice);
      expect(repo.recorded.single.ageOver14, isFalse);
      expect(find.text('약관이 바뀌었어요'), findsNothing);
      expect(find.text('만 14세 이상이에요'), findsNothing);
      expect(find.byType(RoleSelectPage), findsOneWidget);
    },
  );

  testWidgets('offers a retry when the silent record fails', (tester) async {
    final me = _first(age: false);
    final repo = FakeConsentRepository(me: me)
      ..failures.add(const ConsentFailure());
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: me,
      overrides: [consentRepositoryProvider.overrideWithValue(repo)],
    );

    expect(find.text('동의를 저장하지 못했어요.'), findsOneWidget);
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(repo.recorded, hasLength(1));
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets('fits at 1.3x text scale', (tester) async {
    useSmallPhoneWithLargeText(tester);
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: _versionChanged(age: true),
    );

    expect(tester.takeException(), isNull);
    // 줄이 길어도 스크롤로 닿고 시작 버튼은 화면 안에 있다.
    await _check(tester, ConsentPage.termsRowKey);
    await _check(tester, ConsentPage.privacyRowKey);
    await _check(tester, ConsentPage.ageRowKey);
    expect(_startEnabled(tester), isTrue);
    final button = tester.getRect(find.byKey(ConsentPage.startKey));
    expect(
      button.bottom,
      lessThanOrEqualTo(tester.view.physicalSize.height / 3),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('fits the age screen at 1.3x text scale', (tester) async {
    useSmallPhoneWithLargeText(tester);
    await pumpCoraApp(tester, auth: _signedIn(), me: _first(age: true));

    expect(find.text('만 14세 이상이에요'), findsOneWidget);
    expect(find.byKey(ConsentPage.ageConfirmKey), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'shows the version-changed consent screen before role selection',
    (tester) async {
      // 옵션 B(첫 로그인에도 화면)는 쓰지 않으므로, 같은 라우팅 규칙을 약관 버전이 바뀐 경우로 시험한다.
      await pumpCoraApp(tester, auth: _signedIn(), me: _versionChanged());

      expect(find.byType(ConsentPage), findsOneWidget);
      expect(find.byType(RoleSelectPage), findsNothing);
      expect(currentPath(tester), AppRoutes.consent);
    },
  );

  testWidgets('keeps a user with a role on the consent screen until agreed', (
    tester,
  ) async {
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: _versionChanged(role: UserRole.creator),
    );

    // 홈으로 가려 해도 동의 화면이 먼저다.
    routerOf(tester).go(AppRoutes.creator);
    await tester.pumpAndSettle();
    expect(currentPath(tester), AppRoutes.consent);

    await _check(tester, ConsentPage.termsRowKey);
    await _check(tester, ConsentPage.privacyRowKey);
    await tester.tap(find.byKey(ConsentPage.startKey));
    await tester.pumpAndSettle();

    expect(currentPath(tester), isNot(AppRoutes.consent));
    expect(find.byType(ConsentPage), findsNothing);
  });
}

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/keep/presentation/pages/profile_menu_page.dart';
import 'package:cora/features/onboarding/presentation/pages/role_select_page.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/creator_profile/presentation/pages/creator_profile_setup_page.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../creator_profile/fake_creator_profile_repository.dart';
import 'fake_me_repository.dart';

FakeAuthRepository _signedIn() =>
    FakeAuthRepository(session: FakeAuthRepository.signedInSession);

void main() {
  testWidgets(
    'the brand profile menu opens the profile menu with the keep box',
    (tester) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: _signedIn(),
        me: FakeMeRepository(role: UserRole.brand),
      );
      expect(currentPath(tester), AppRoutes.brand);

      await openBrandProfile(tester);

      expect(find.text('프로필'), findsOneWidget);
      expect(find.byType(ProfileMenuPage), findsOneWidget);
      expect(find.text('보관함'), findsOneWidget);
      expect(find.text('역할 다시 고르기'), findsOneWidget);
      expect(find.text('로그아웃'), findsOneWidget);
    },
  );

  testWidgets('re-picking a role starts from the current role and saves', (
    tester,
  ) async {
    usePhone(tester);
    final me = FakeMeRepository(role: UserRole.brand);
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: me,
      overrides: [
        creatorProfileRepositoryProvider.overrideWithValue(
          FakeCreatorProfileRepository(),
        ),
      ],
    );
    await openBrandProfile(tester);
    expect(find.text('프로필'), findsOneWidget);

    await tester.tap(find.text('역할 다시 고르기'));
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.role);
    expect(find.text('가게 링크로 시작하기'), findsOneWidget);

    // 브랜드 계정은 광고주 카드가 골라진 채로 열리고, 크리에이터로 바꾸면 저장한다.
    await tester.tap(find.text('콘텐츠를 만들고 싶어요'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('내 협업 원칙 정하기'));
    await tester.pumpAndSettle();

    expect(me.savedRole, UserRole.creator);
    expect(find.byType(CreatorProfileSetupPage), findsOneWidget);
  });

  testWidgets('logging out from a home returns to /login', (tester) async {
    usePhone(tester);
    final auth = _signedIn();
    await pumpCoraApp(
      tester,
      auth: auth,
      me: FakeMeRepository(role: UserRole.brand),
    );
    await openBrandProfile(tester);

    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    expect(auth.signOutCalls, 1);
    expect(find.byType(LoginPage), findsOneWidget);
  });

  testWidgets('signing in again as a new user asks for a role again', (
    tester,
  ) async {
    usePhone(tester);
    final me = FakeMeRepository(role: UserRole.brand);
    await pumpCoraApp(tester, auth: _signedIn(), me: me);
    await openBrandProfile(tester);
    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    me.role = null;
    await tester.tap(find.text('카카오로 계속하기'));
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(me.fetchCalls, 2);
  });
}

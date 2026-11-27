import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/keep/presentation/pages/profile_menu_page.dart';
import 'package:cora/features/onboarding/presentation/pages/role_select_page.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';

import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../creator_profile/fake_creator_profile_repository.dart';
import '../store_browse/fake_store_browse_repository.dart';
import 'fake_me_repository.dart';

FakeAuthRepository _signedIn() =>
    FakeAuthRepository(session: FakeAuthRepository.signedInSession);

/// 프로필이 있는 크리에이터의 홈(`/creator`)을 띄우는 데 필요한 것들.
List<Override> _creatorHome() => [
  creatorProfileRepositoryProvider.overrideWithValue(
    FakeCreatorProfileRepository(
      profile: const CreatorProfile(displayName: '서윤', regionSido: '서울특별시'),
    ),
  ),
  storeBrowseRepositoryProvider.overrideWithValue(FakeStoreBrowseRepository()),
];

void main() {
  testWidgets('the profile menu opens with the keep box', (tester) async {
    usePhone(tester);
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: FakeMeRepository(role: UserRole.creator),
      overrides: _creatorHome(),
    );
    expect(currentPath(tester), AppRoutes.creator);

    await openProfileMenu(tester);

    expect(find.text('프로필'), findsOneWidget);
    expect(find.byType(ProfileMenuPage), findsOneWidget);
    expect(find.text('보관함'), findsOneWidget);
    expect(find.text('역할 다시 고르기'), findsOneWidget);
    expect(find.text('로그아웃'), findsOneWidget);
  });

  testWidgets('re-picking a role starts from the current role and saves', (
    tester,
  ) async {
    usePhone(tester);
    final me = FakeMeRepository(role: UserRole.creator);
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: me,
      overrides: _creatorHome(),
    );
    await openProfileMenu(tester);
    expect(find.text('프로필'), findsOneWidget);

    await tester.tap(find.text('역할 다시 고르기'));
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.role);
    expect(find.text('내 협업 원칙 정하기'), findsOneWidget);

    // 크리에이터 계정은 크리에이터 카드가 골라진 채로 열리고, 광고주 카드로 바꾸면 저장한다.
    await tester.tap(find.text('가게와 브랜드를 알리고 싶어요'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('가게 링크로 시작하기'));
    await tester.pumpAndSettle();

    expect(me.savedRole, UserRole.store);
    expect(find.byType(StoreNaverSearchPage), findsOneWidget);
  });

  testWidgets('logging out from a home returns to /login', (tester) async {
    usePhone(tester);
    final auth = _signedIn();
    await pumpCoraApp(
      tester,
      auth: auth,
      me: FakeMeRepository(role: UserRole.creator),
      overrides: _creatorHome(),
    );
    await openProfileMenu(tester);

    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    expect(auth.signOutCalls, 1);
    expect(find.byType(LoginPage), findsOneWidget);
  });

  testWidgets('signing in again as a new user asks for a role again', (
    tester,
  ) async {
    usePhone(tester);
    final me = FakeMeRepository(role: UserRole.creator);
    await pumpCoraApp(
      tester,
      auth: _signedIn(),
      me: me,
      overrides: _creatorHome(),
    );
    await openProfileMenu(tester);
    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    me.role = null;
    await tester.tap(find.text('카카오로 계속하기'));
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(me.fetchCalls, 2);
  });
}

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora/features/keep/presentation/pages/keep_list_page.dart';
import 'package:cora/features/keep/presentation/pages/profile_menu_page.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../onboarding/fake_me_repository.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp, topPath;
import 'fake_keep_repository.dart';

void main() {
  setUpAll(loadAppFonts);

  testWidgets('the brand profile tab opens a menu with the keep box', (
    tester,
  ) async {
    usePhone(tester);
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: FakeMeRepository(role: UserRole.brand),
      overrides: [
        keepRepositoryProvider.overrideWithValue(FakeKeepRepository()),
      ],
    );

    await openBrandProfile(tester);

    expect(find.byType(ProfileMenuPage), findsOneWidget);
    expect(find.text('프로필'), findsOneWidget);
    expect(find.text('보관함'), findsOneWidget);
    expect(find.text('역할 다시 고르기'), findsOneWidget);
    expect(find.text('로그아웃'), findsOneWidget);
    // 브랜드에게는 대표 게시물이 없다.
    expect(find.text('대표 게시물'), findsNothing);

    await tester.tap(find.text('보관함'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.keep);
    expect(find.byType(KeepListPage), findsOneWidget);
    // 브랜드는 크리에이터를 다시 만난다.
    expect(find.text('다시 만나고 싶은 크리에이터'), findsOneWidget);
  });

  testWidgets('the creator profile tab has the keep box and featured posts', (
    tester,
  ) async {
    await pumpCreatorApp(
      tester,
      overrides: [
        keepRepositoryProvider.overrideWithValue(FakeKeepRepository()),
      ],
    );

    await tester.tap(find.text('프로필'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.profile);
    expect(find.text('대표 게시물'), findsOneWidget);
    expect(find.text('보관함'), findsOneWidget);

    await tester.tap(find.text('보관함'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.keep);
    // 크리에이터는 브랜드를 다시 만난다.
    expect(find.text('다시 만나고 싶은 브랜드'), findsOneWidget);
  });

  testWidgets('goes back to where the menu was opened from', (tester) async {
    await pumpCreatorApp(tester);
    await tester.tap(find.text('프로필'));
    await tester.pumpAndSettle();

    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creator);
  });
}

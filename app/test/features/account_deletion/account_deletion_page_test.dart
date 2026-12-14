import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/account_deletion/domain/account_deletion_repository.dart';
import 'package:cora/features/account_deletion/presentation/account_deletion_text.dart';
import 'package:cora/features/account_deletion/presentation/pages/account_deletion_page.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp, topPath;
import 'fake_account_deletion_repository.dart';

Future<FakeAccountDeletionRepository> _open(
  WidgetTester tester, {
  FakeAccountDeletionRepository? repo,
}) async {
  final fake = repo ?? FakeAccountDeletionRepository();
  await pumpCreatorApp(
    tester,
    overrides: [accountDeletionRepositoryProvider.overrideWithValue(fake)],
  );
  routerOf(tester).push(AppRoutes.accountDeletion);
  await tester.pumpAndSettle();
  return fake;
}

FakeAuthRepository _auth(WidgetTester tester) =>
    containerOf(tester).read(authRepositoryProvider) as FakeAuthRepository;

void main() {
  setUpAll(loadAppFonts);

  testWidgets('toasts the server reason when deletion is refused, every time', (
    tester,
  ) async {
    final repo = await _open(
      tester,
      repo: FakeAccountDeletionRepository()
        ..refuseWith = '진행 중인 협업이 끝나면 탈퇴할 수 있어요.',
    );

    expect(find.text(AccountDeletionText.heading), findsOneWidget);
    await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
    await tester.pumpAndSettle();

    // 서버 문구가 토스트로 그대로 뜨고(단추 위 본문에는 남지 않는다), 로그아웃되지 않고 이 화면에 머문다.
    expect(find.text('진행 중인 협업이 끝나면 탈퇴할 수 있어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(AccountDeletionPage),
        matching: find.text('진행 중인 협업이 끝나면 탈퇴할 수 있어요.'),
      ),
      findsNothing,
    );
    expect(repo.requests, 1);
    expect(_auth(tester).signOutCalls, 0);
    expect(topPath(tester), AppRoutes.accountDeletion);

    // 토스트가 사라진 뒤 다시 눌러 볼 수 있고, 같은 거절이 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('진행 중인 협업이 끝나면 탈퇴할 수 있어요.'), findsNothing);
    await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
    await tester.pumpAndSettle();
    expect(repo.requests, 2);
    expect(find.text('진행 중인 협업이 끝나면 탈퇴할 수 있어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('toasts a general message when the request cannot be sent', (
    tester,
  ) async {
    final repo = await _open(
      tester,
      repo: FakeAccountDeletionRepository()..failNext = true,
    );

    await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
    await tester.pumpAndSettle();

    expect(find.text(AccountDeletionText.failed), findsOneWidget);
    expect(repo.requests, 1);
    expect(_auth(tester).signOutCalls, 0);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('signs out after deletion is accepted', (tester) async {
    final repo = await _open(tester);

    await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
    await tester.pumpAndSettle();

    expect(repo.requests, 1);
    expect(_auth(tester).signOutCalls, 1);
    // 세션이 끝나 라우터가 로그인(E1)으로 보낸다.
    expect(currentPath(tester), AppRoutes.login);
  });

  testWidgets('cancel goes back without sending a request', (tester) async {
    final repo = await _open(tester);

    await tester.tap(find.byKey(AccountDeletionPage.cancelKey));
    await tester.pumpAndSettle();

    expect(repo.requests, 0);
    expect(topPath(tester), isNot(AppRoutes.accountDeletion));
  });
}

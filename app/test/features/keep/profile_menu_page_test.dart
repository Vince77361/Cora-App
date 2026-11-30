import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp, topPath;
import 'fake_keep_repository.dart';

void main() {
  setUpAll(loadAppFonts);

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
    // 크리에이터는 광고주를 다시 만난다.
    expect(find.text('다시 만나고 싶은 광고주'), findsOneWidget);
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

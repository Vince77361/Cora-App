import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_bottom_nav.dart';
import 'package:cora/features/interests/domain/interest_card.dart';
import 'package:cora/features/interests/domain/interests_repository.dart';
import 'package:cora/features/interests/presentation/pages/interests_page.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp;
import '../store_home/store_home_harness.dart' show topPath;
import 'fake_interests_repository.dart';

Finder _navLabel(String label) =>
    find.descendant(of: find.byType(CoraBottomNav), matching: find.text(label));

void main() {
  setUpAll(loadAppFonts);

  testWidgets('the creator menu opens the creator interests screen with no '
      'comparison', (tester) async {
    await pumpCreatorApp(
      tester,
      overrides: [
        interestsRepositoryProvider.overrideWithValue(
          FakeInterestsRepository(
            cards: [
              campaignCard('k1', name: '모아 스튜디오', state: InterestState.held),
            ],
          ),
        ),
      ],
    );

    await tester.tap(_navLabel('관심'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorInterests);
    expect(find.byType(InterestsPage), findsOneWidget);
    expect(find.text('모아 스튜디오'), findsOneWidget);
    expect(find.textContaining('비교'), findsNothing);
    // 준비 중 자리 화면이 아니다.
    expect(find.text('준비 중이에요.'), findsNothing);
  });
}

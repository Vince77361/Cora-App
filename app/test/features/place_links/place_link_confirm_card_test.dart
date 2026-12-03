import 'package:cora/features/collaboration/presentation/link_launcher.dart';
import 'package:cora/features/place_links/domain/place_link_repository.dart';
import 'package:cora/features/place_links/presentation/widgets/pending_place_links_section.dart';
import 'package:cora/features/place_links/presentation/widgets/place_link_confirm_card.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/cora_test_app.dart';
import '../../support/load_app_fonts.dart';
import '../collaboration/store_collaboration_harness.dart'
    show FakeLinkLauncher;
import 'fake_place_link_repository.dart';

Future<void> _pumpCard(
  WidgetTester tester, {
  required PlaceLinkConfirmCard card,
  required FakeLinkLauncher links,
}) => tester.pumpWidget(
  ProviderScope(
    overrides: [externalLinkLauncherProvider.overrideWithValue(links)],
    child: coraTestApp(card),
  ),
);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the post place and my store and sends yes', (
    tester,
  ) async {
    final answers = <bool>[];
    final links = FakeLinkLauncher();
    await _pumpCard(
      tester,
      links: links,
      card: PlaceLinkConfirmCard(card: placeLinkCard(), onAnswer: answers.add),
    );

    expect(find.text('이 가게가 맞나요?'), findsOneWidget);
    expect(find.text('하루카페 · 서울 성동구 아차산로 33'), findsOneWidget);
    expect(find.text('내 가게: 한그릇 라멘'), findsOneWidget);

    await tester.tap(find.text('글 보기'));
    await tester.pump();
    expect(links.opened, [
      openableLink('https://blog.naver.com/coratest/place-confirm1'),
    ]);

    await tester.tap(find.text('맞아요'));
    await tester.tap(find.text('아니에요'));
    expect(answers, [true, false]);
  });

  testWidgets('shows 주소 없음 when the post has no address', (tester) async {
    await _pumpCard(
      tester,
      links: FakeLinkLauncher(),
      card: PlaceLinkConfirmCard(
        card: placeLinkCard(refAddress: null),
        onAnswer: (_) {},
      ),
    );

    expect(find.text('하루카페 · 주소 없음'), findsOneWidget);
  });

  testWidgets('hides the post link when the url cannot be opened', (
    tester,
  ) async {
    await _pumpCard(
      tester,
      links: FakeLinkLauncher(),
      card: PlaceLinkConfirmCard(
        card: placeLinkCard(postUrl: 'javascript:alert(1)'),
        onAnswer: (_) {},
      ),
    );

    expect(find.text('글 보기'), findsNothing);
  });

  testWidgets('draws nothing when there is no pending card', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          placeLinkRepositoryProvider.overrideWithValue(
            FakePlaceLinkRepository(),
          ),
        ],
        child: coraTestApp(const PendingPlaceLinksSection()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(PlaceLinkConfirmCard), findsNothing);
    expect(find.text('이 가게가 맞나요?'), findsNothing);
  });

  testWidgets('shows the newest three pending cards and answers one', (
    tester,
  ) async {
    final repo = FakePlaceLinkRepository(
      cards: [for (var i = 1; i <= 5; i++) placeLinkCard(id: 'link-$i')],
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          placeLinkRepositoryProvider.overrideWithValue(repo),
          externalLinkLauncherProvider.overrideWithValue(FakeLinkLauncher()),
        ],
        child: coraTestApp(
          const SingleChildScrollView(child: PendingPlaceLinksSection()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(PlaceLinkConfirmCard), findsNWidgets(3));

    await tester.tap(find.text('맞아요').first);
    await tester.pumpAndSettle();

    expect(repo.answered.single, (id: 'link-1', answer: 'confirm'));
    // 답한 카드는 빠지고, 가려져 있던 네 번째가 올라온다.
    expect(find.byType(PlaceLinkConfirmCard), findsNWidgets(3));
  });
}

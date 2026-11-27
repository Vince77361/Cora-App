import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/keep/presentation/proposal_launcher.dart';
import 'package:cora/features/offers/presentation/pages/send_offer_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';

/// 실제 제안 화면의 라우트에 자리 화면을 놓고, 실제 [RouteProposalLauncher]가 어떤 경로와 받는 사람을 넘기는지 본다.
void main() {
  setUpAll(loadAppFonts);

  testWidgets(
    'opens the store offer screen for the creator with the recipient',
    (tester) async {
      useCanvasPhone(tester);
      final opened = <(String, Object?)>[];
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) => Scaffold(
              body: TextButton(
                onPressed: () => const RouteProposalLauncher().openOffer(
                  context,
                  creatorId: 'creator-7',
                  creatorName: '서윤의 작은 취향',
                  photoUrl: 'https://picsum.photos/seed/s/100',
                ),
                child: const Text('열기'),
              ),
            ),
          ),
          GoRoute(
            path: '/store/offers/new/:creatorId',
            builder: (context, state) {
              opened.add((state.uri.path, state.extra));
              return const Scaffold(body: Text('A5'));
            },
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(MaterialApp.router(routerConfig: router));

      await tester.tap(find.text('열기'));
      await tester.pumpAndSettle();

      expect(opened.single.$1, AppRoutes.storeOfferNew('creator-7'));
      final args = opened.single.$2! as SendOfferArgs;
      expect(args.creator!.userId, 'creator-7');
      expect(args.creator!.displayName, '서윤의 작은 취향');
      expect(args.creator!.photoUrl, 'https://picsum.photos/seed/s/100');
      // 회고의 값을 담는 자리가 없다.
      expect(args.start, isNull);
    },
  );

  testWidgets('opens F6 for the store with no pitch', (tester) async {
    useCanvasPhone(tester);
    final opened = <(String, Object?)>[];
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => Scaffold(
            body: TextButton(
              onPressed: () => const RouteProposalLauncher().openStoreProposal(
                context,
                storeId: 'store-9',
              ),
              child: const Text('열기'),
            ),
          ),
        ),
        GoRoute(
          path: AppRoutes.creatorStoreProposalPattern,
          builder: (context, state) {
            opened.add((state.uri.path, state.extra));
            return const Scaffold(body: Text('F6'));
          },
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));

    await tester.tap(find.text('열기'));
    await tester.pumpAndSettle();

    expect(opened.single.$1, AppRoutes.creatorStoreProposal('store-9'));
    expect(opened.single.$2, isNull);
  });
}

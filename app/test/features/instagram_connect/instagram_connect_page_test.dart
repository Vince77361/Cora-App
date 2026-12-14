import 'package:cora/core/config/app_config.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/instagram_connect/data/connect_url_launcher.dart';
import 'package:cora/features/instagram_connect/domain/instagram_connection.dart';
import 'package:cora/features/instagram_connect/domain/instagram_repository.dart';
import 'package:cora/features/instagram_connect/data/sns_callback_link.dart';
import 'package:cora/features/instagram_connect/presentation/pages/instagram_connect_page.dart';
import 'package:cora/features/instagram_connect/presentation/viewmodels/sns_callback_inbox.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_connect_url_launcher.dart';
import 'fake_instagram_repository.dart';

Future<void> _open(
  WidgetTester tester,
  FakeInstagramRepository repo, {
  CoraEnv env = CoraEnv.dev,
  bool smallPhoneLargeText = false,
  FakeConnectUrlLauncher? launcher,
}) async {
  await pumpCreatorApp(
    tester,
    instagram: repo,
    overrides: [
      if (launcher != null)
        connectUrlLauncherProvider.overrideWithValue(launcher),
    ],
    env: env,
    smallPhoneLargeText: smallPhoneLargeText,
  );
  routerOf(tester).push(AppRoutes.creatorInstagram);
  await tester.pumpAndSettle();
}

SnsCallbackInbox _inbox(WidgetTester tester) => ProviderScope.containerOf(
  tester.element(find.byType(InstagramConnectPage)),
).read(snsCallbackInboxProvider.notifier);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('asks to connect instagram', (tester) async {
    await _open(tester, FakeInstagramRepository());

    expect(topPath(tester), AppRoutes.creatorInstagram);
    expect(find.text('인스타그램을\n연동해 주세요'), findsOneWidget);
    expect(find.text('조회수를 세고, 내 게시물만 제출할 수 있게 해요.'), findsOneWidget);
    expect(find.text('인스타그램 연동하기'), findsOneWidget);
  });

  testWidgets('connects through the fake connect screen in a dev build', (
    tester,
  ) async {
    final repo = FakeInstagramRepository();
    await _open(tester, repo);

    await tester.tap(find.text('인스타그램 연동하기'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.devFakeInstagram);
    expect(find.text('개발용 인스타그램 연결'), findsOneWidget);
    // 아이디를 비워 두면 연결할 수 없다.
    await tester.tap(find.text('연결하기'));
    await tester.pumpAndSettle();
    expect(repo.completed, isEmpty);

    await tester.enterText(find.byType(TextField), 'haru_cup');
    await tester.pump();
    await tester.tap(find.text('연결하기'));
    await tester.pumpAndSettle();

    expect(repo.completed, ['haru_cup']);
    expect(topPath(tester), AppRoutes.creatorInstagram);
    expect(find.text('@haru_cup 연동됨'), findsOneWidget);
    expect(find.text('인스타그램 연동하기'), findsNothing);
  });

  testWidgets('fake connect page completes with the state from begin', (
    tester,
  ) async {
    final repo = FakeInstagramRepository();
    await _open(tester, repo);

    await tester.tap(find.text('인스타그램 연동하기'));
    await tester.pumpAndSettle();
    // 화면을 여는 것만으로는 서버에 연결을 시작하지 않는다. 연결하기를 눌러야 state를 받는다.
    expect(repo.beginCalls, 0);
    await tester.enterText(find.byType(TextField), 'haru_cup');
    await tester.pump();
    await tester.tap(find.text('연결하기'));
    await tester.pumpAndSettle();

    expect(repo.beginCalls, 1);
    expect(repo.completedStates, [repo.lastState]);
    expect(find.text('@haru_cup 연동됨'), findsOneWidget);
  });

  testWidgets('shows the connected account when already connected', (
    tester,
  ) async {
    await _open(
      tester,
      FakeInstagramRepository(
        connection: const InstagramConnection(
          handle: 'haru_cup',
          followers: 1200,
        ),
      ),
    );

    expect(find.text('@haru_cup 연동됨'), findsOneWidget);
    expect(find.text('인스타그램 연동하기'), findsNothing);
  });

  testWidgets('shows the server message and stays usable when it fails', (
    tester,
  ) async {
    final repo = FakeInstagramRepository()
      ..failComplete = const InstagramFailure(
        message: '이미 다른 계정에 연결된 인스타그램 아이디예요.',
      );
    await _open(tester, repo);

    await tester.tap(find.text('인스타그램 연동하기'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'taken');
    await tester.pump();
    await tester.tap(find.text('연결하기'));
    await tester.pumpAndSettle();

    expect(find.text('이미 다른 계정에 연결된 인스타그램 아이디예요.'), findsOneWidget);
    expect(topPath(tester), AppRoutes.devFakeInstagram);

    repo.failComplete = null;
    await tester.tap(find.text('연결하기'));
    await tester.pumpAndSettle();
    expect(find.text('@taken 연동됨'), findsOneWidget);
  });

  testWidgets('shows a generic message once when the server gives none', (
    tester,
  ) async {
    final repo = FakeInstagramRepository()
      ..failComplete = const InstagramFailure();
    await _open(tester, repo);

    await tester.tap(find.text('인스타그램 연동하기'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'haru_cup');
    await tester.pump();
    await tester.tap(find.text('연결하기'));
    await tester.pumpAndSettle();

    // 개발용 가짜 연결 화면이 위에 열려 있어도 문구는 하나만 보인다(그 화면의 줄).
    expect(find.text('연동하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
  });

  testWidgets('does not open the fake screen outside a dev environment', (
    tester,
  ) async {
    final repo = FakeInstagramRepository();
    final launcher = FakeConnectUrlLauncher();
    await _open(tester, repo, env: CoraEnv.prod, launcher: launcher);

    await tester.tap(find.text('인스타그램 연동하기'));
    await tester.pumpAndSettle();

    // 실제 연결: 받은 주소를 외부 브라우저로 열고 돌아올 때까지 기다린다.
    expect(repo.beginCalls, 1);
    expect(launcher.opened, [
      'https://api.instagram.test/oauth/authorize?state=state-1',
    ]);
    expect(topPath(tester), AppRoutes.creatorInstagram);
    // "곧 열려요" 안내는 더 쓰지 않는다. 실패 문구도 아직 없다.
    expect(find.text('인스타그램 연동은 곧 열려요.'), findsNothing);
    expect(find.text('연동하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    // 기다리는 동안 버튼이 눌리지 않는다.
    final button = tester.widget<CoraPrimaryButton>(
      find.widgetWithText(CoraPrimaryButton, '인스타그램 연동하기'),
    );
    expect(button.onPressed, isNull);
  });

  testWidgets(
    'a denied link while waiting shows the failure and re-enables the button',
    (tester) async {
      final repo = FakeInstagramRepository();
      await _open(
        tester,
        repo,
        env: CoraEnv.prod,
        launcher: FakeConnectUrlLauncher(),
      );
      await tester.tap(find.text('인스타그램 연동하기'));
      await tester.pumpAndSettle();

      _inbox(tester).deliver(const SnsCallback.denied());
      await tester.pumpAndSettle();

      // 토스트로만 뜨고 연동 단추 위 본문에는 남지 않는다.
      expect(find.text('연동하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(InstagramConnectPage),
          matching: find.text('연동하지 못했어요. 다시 시도해 주세요.'),
        ),
        findsNothing,
      );
      final button = tester.widget<CoraPrimaryButton>(
        find.widgetWithText(CoraPrimaryButton, '인스타그램 연동하기'),
      );
      expect(button.onPressed, isNotNull);
      expect(repo.completed, isEmpty);

      // 토스트가 사라진 뒤 다시 거절돼도 다시 뜬다.
      await tester.pump(const Duration(seconds: 4));
      expect(find.text('연동하지 못했어요. 다시 시도해 주세요.'), findsNothing);
      await tester.tap(find.text('인스타그램 연동하기'));
      await tester.pumpAndSettle();
      _inbox(tester).deliver(const SnsCallback.denied());
      await tester.pumpAndSettle();
      expect(find.text('연동하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
    },
  );

  testWidgets('a granted link while waiting connects the account', (
    tester,
  ) async {
    final repo = FakeInstagramRepository();
    await _open(
      tester,
      repo,
      env: CoraEnv.prod,
      launcher: FakeConnectUrlLauncher(),
    );
    await tester.tap(find.text('인스타그램 연동하기'));
    await tester.pumpAndSettle();

    _inbox(
      tester,
    ).deliver(SnsCallback.granted(code: 'haru_cup', state: repo.lastState!));
    await tester.pumpAndSettle();

    expect(repo.completedStates, [repo.lastState]);
    expect(find.text('@haru_cup 연동됨'), findsOneWidget);
  });

  testWidgets('shows an error with retry when loading fails', (tester) async {
    final repo = FakeInstagramRepository()..failFetch = true;
    await _open(tester, repo);

    expect(find.text('인스타그램 연동 상태를 불러오지 못했어요.'), findsOneWidget);
    repo.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('인스타그램 연동하기'), findsOneWidget);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await _open(tester, FakeInstagramRepository(), smallPhoneLargeText: true);

    expect(tester.takeException(), isNull);
    expect(find.text('인스타그램 연동하기'), findsOneWidget);
  });
}

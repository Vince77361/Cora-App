import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/chat/domain/chat_repository.dart';
import 'package:cora/features/chat/domain/message.dart';
import 'package:cora/features/instagram_connect/domain/instagram_repository.dart';
import 'package:cora/features/interests/domain/interests_repository.dart';
import 'package:cora/features/server_config/domain/server_config_repository.dart';
import 'package:cora/features/interests/domain/match_info.dart';
import 'package:cora/features/interests/presentation/pages/match_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../chat/chat_fixtures.dart';
import '../instagram_connect/fake_instagram_repository.dart';
import '../server_config/fake_server_config_repository.dart';
import 'fake_interests_repository.dart';

/// 시트를 여는 단추 하나가 있는 화면. 시트가 가는 경로(06, 07)는 위치 글자만 보이는 빈 화면이고 위치를 기록한다.
Future<({List<String> opened, List<MatchSheetResult> results})> _pump(
  WidgetTester tester,
  MatchInfo info, {
  ThemeData? theme,
  String start = '/start',
  FakeInterestsRepository? repo,
  FakeChatRepository? chat,
}) async {
  useCanvasPhone(tester);
  final opened = <String>[];
  final results = <MatchSheetResult>[];
  Widget stub(GoRouterState state) {
    opened.add(state.uri.toString());
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  final router = GoRouter(
    initialLocation: start,
    routes: [
      GoRoute(
        path: start,
        builder: (context, state) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () async =>
                  results.add(await showMatchSheet(context, info)),
              child: const Text('open sheet'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: '/collaborations/:id/terms',
        builder: (context, state) => stub(state),
      ),
      // 보낸 제안은 그 협업의 07(진행 단계)로 이어진다. 여기서는 위치만 기록한다.
      GoRoute(
        path: AppRoutes.collaborationProgressPattern,
        builder: (c, s) => stub(s),
      ),
      GoRoute(path: '/creator/instagram', builder: (c, s) => stub(s)),
      GoRoute(path: '/chats/:id', builder: (context, state) => stub(state)),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        interestsRepositoryProvider.overrideWithValue(
          repo ?? FakeInterestsRepository(),
        ),
        chatRepositoryProvider.overrideWithValue(chat ?? FakeChatRepository()),
        serverConfigRepositoryProvider.overrideWithValue(
          FakeServerConfigRepository(),
        ),
        instagramRepositoryProvider.overrideWithValue(
          FakeInstagramRepository(),
        ),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('open sheet'));
  await tester.pumpAndSettle();
  return (opened: opened, results: results);
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('the match sheet shows the campaign badge and only the '
      'view-proposals button', (tester) async {
    await _pump(tester, matchInfo());

    expect(find.text('느린 결, 일상의 주얼리 캠페인에서 연결'), findsOneWidget);
    expect(find.text('서로를 골랐어요.'), findsOneWidget);
    expect(
      find.text(
        '모아 스튜디오와 서윤의 작은 취향이 서로의 콘텐츠에 관심을 표시했어요. '
        '아직 계약이나 지급 의무는 생기지 않아요.',
      ),
      findsOneWidget,
    );
    expect(find.text('받은 제안 보기 · 1건'), findsOneWidget);
    // `내가 먼저 제안하기`는 브랜드 보상 제안 흐름(F1·F2)을 열던 것이라 그 흐름과 함께 지웠다(광고주 통합 1).
    expect(find.text('내가 먼저 제안하기'), findsNothing);
  });

  testWidgets('the badge falls back to the brand name without a tagline', (
    tester,
  ) async {
    await _pump(tester, matchInfo(brandTagline: null));

    expect(find.text('모아 스튜디오 캠페인에서 연결'), findsOneWidget);
  });

  testWidgets('the sentence takes the josa of each name', (tester) async {
    await _pump(tester, matchInfo(brandName: '한그릇', creatorName: '하루 한 컵'));

    expect(find.textContaining('한그릇과 하루 한 컵이 서로의 콘텐츠에'), findsOneWidget);
  });

  testWidgets('the button says view proposals without a count when there is '
      'none', (tester) async {
    await _pump(tester, matchInfo(pendingProposals: 0));

    expect(find.text('제안 보기'), findsOneWidget);
    expect(find.textContaining('받은 제안 보기'), findsNothing);
  });

  testWidgets('the match sheet no longer has the keep-browsing button', (
    tester,
  ) async {
    await _pump(tester, matchInfo());

    expect(find.text('계속 둘러보기'), findsNothing);
    expect(find.text('협업 조건 확인하기'), findsNothing);
  });

  testWidgets('the match sheet has the first greeting field above the '
      'buttons', (tester) async {
    await _pump(tester, matchInfo());

    expect(find.byType(TextField), findsOneWidget);
    expect(find.text('콘텐츠에 대한 첫 인사 남기기'), findsOneWidget);
    expect(find.bySemanticsLabel('첫 메시지 보내기'), findsOneWidget);
    // 캔버스 순서: 본문 → 입력 → 받은 제안 보기.
    final field = tester.getTopLeft(find.byType(TextField)).dy;
    final proposals = tester.getTopLeft(find.text('받은 제안 보기 · 1건')).dy;
    expect(field, lessThan(proposals));
  });

  testWidgets('without a conversation there is no greeting field', (
    tester,
  ) async {
    await _pump(tester, matchInfo(conversationId: null));

    expect(find.byType(TextField), findsNothing);
    expect(find.text('받은 제안 보기 · 1건'), findsOneWidget);
  });

  testWidgets('the match sheet sends the greeting into the conversation', (
    tester,
  ) async {
    final chat = FakeChatRepository();
    final env = await _pump(
      tester,
      matchInfo(conversationId: 'room-7'),
      chat: chat,
    );

    await tester.enterText(find.byType(TextField), '  콘텐츠 잘 봤어요!  ');
    await tester.tap(find.bySemanticsLabel('첫 메시지 보내기'));
    await tester.pumpAndSettle();

    final sent = chat.sends.single;
    expect(sent.id, 'room-7');
    expect(sent.kind, MessageKind.text);
    expect(chat.messages['room-7']!.single.text, '콘텐츠 잘 봤어요!');
    // 보낸 뒤 그 방(D3)으로 간다.
    expect(env.opened, ['/chats/room-7']);
    expect(env.results, [MatchSheetResult.moved]);
    expect(find.text('서로를 골랐어요.'), findsNothing);
  });

  testWidgets('the send circle does nothing while the greeting is empty', (
    tester,
  ) async {
    final chat = FakeChatRepository();
    final env = await _pump(tester, matchInfo(), chat: chat);

    await tester.tap(find.bySemanticsLabel('첫 메시지 보내기'));
    await tester.pumpAndSettle();

    expect(chat.sends, isEmpty);
    expect(env.opened, isEmpty);
    expect(find.text('서로를 골랐어요.'), findsOneWidget);
  });

  testWidgets('a failed greeting stays on the sheet with the failure text and '
      'keeps what I wrote', (tester) async {
    final chat = FakeChatRepository()..sendFailure = const ChatFailure.failed();
    final env = await _pump(tester, matchInfo(), chat: chat);

    await tester.enterText(find.byType(TextField), '안녕하세요');
    await tester.tap(find.bySemanticsLabel('첫 메시지 보내기'));
    await tester.pumpAndSettle();

    expect(find.text('첫 인사를 보내지 못했어요. 대화에서 다시 보내 주세요.'), findsOneWidget);
    expect(find.text('서로를 골랐어요.'), findsOneWidget);
    expect(env.opened, isEmpty);

    // 다시 누르면 같은 clientId로 보낸다(서버가 두 번 만들지 않는다).
    chat.sendFailure = null;
    await tester.tap(find.bySemanticsLabel('첫 메시지 보내기'));
    await tester.pumpAndSettle();
    expect(chat.sends, hasLength(2));
    expect(chat.sends.first.clientId, chat.sends.last.clientId);
    expect(chat.messages['conv-1'], hasLength(1));
    expect(env.opened, ['/chats/conv-1']);
  });

  testWidgets('the received-proposal button sends a written greeting before '
      'moving', (tester) async {
    final chat = FakeChatRepository();
    final env = await _pump(
      tester,
      matchInfo(collaborationId: 'collab-9', conversationId: 'room-9'),
      chat: chat,
    );

    await tester.enterText(find.byType(TextField), '첫 인사예요');
    await tester.tap(find.text('받은 제안 보기 · 1건'));
    await tester.pumpAndSettle();

    expect(chat.sends.single.id, 'room-9');
    expect(chat.messages['room-9']!.single.text, '첫 인사예요');
    expect(env.opened, ['/collaborations/collab-9/terms']);
    expect(env.results, [MatchSheetResult.moved]);
  });

  testWidgets('the received-proposal button sends nothing when the greeting '
      'is empty', (tester) async {
    final chat = FakeChatRepository();
    await _pump(tester, matchInfo(), chat: chat);

    await tester.tap(find.text('받은 제안 보기 · 1건'));
    await tester.pumpAndSettle();

    expect(chat.sends, isEmpty);
  });

  testWidgets('a failed greeting does not block moving to the terms', (
    tester,
  ) async {
    final chat = FakeChatRepository()..sendFailure = const ChatFailure.failed();
    final env = await _pump(
      tester,
      matchInfo(collaborationId: 'collab-9'),
      chat: chat,
    );

    await tester.enterText(find.byType(TextField), '첫 인사예요');
    await tester.tap(find.text('받은 제안 보기 · 1건'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));

    expect(env.opened, ['/collaborations/collab-9/terms']);
    // 시트는 사라졌으니 이동한 화면 위에 실패 안내를 띄운다. 3초 뒤에 걷힌다.
    expect(find.text('첫 인사를 보내지 못했어요. 대화에서 다시 보내 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    await tester.pumpAndSettle();
    expect(find.text('첫 인사를 보내지 못했어요. 대화에서 다시 보내 주세요.'), findsNothing);
  });

  testWidgets('a greeting that was sent shows no failure toast after moving', (
    tester,
  ) async {
    final chat = FakeChatRepository();
    await _pump(tester, matchInfo(), chat: chat);

    await tester.enterText(find.byType(TextField), '첫 인사예요');
    await tester.tap(find.text('받은 제안 보기 · 1건'));
    await tester.pumpAndSettle();

    expect(find.text('첫 인사를 보내지 못했어요. 대화에서 다시 보내 주세요.'), findsNothing);
  });

  testWidgets('the send circle and the move button share one busy guard', (
    tester,
  ) async {
    final chat = FakeChatRepository()..holdSend = Completer<void>();
    final env = await _pump(tester, matchInfo(), chat: chat);

    await tester.enterText(find.byType(TextField), '첫 인사예요');
    await tester.tap(find.bySemanticsLabel('첫 메시지 보내기'));
    await tester.pump();
    // 보내는 동안 다른 버튼을 눌러도 같은 글을 또 보내거나 또 이동하지 않는다.
    await tester.tap(find.text('받은 제안 보기 · 1건'));
    await tester.pump();
    chat.holdSend!.complete();
    await tester.pumpAndSettle();

    expect(chat.sends, hasLength(1));
    expect(env.opened, ['/chats/conv-1']);
    expect(env.results, [MatchSheetResult.moved]);
  });

  testWidgets('the sheet scrolls and keeps the input above an open keyboard '
      'on a 393 x 852 phone', (tester) async {
    await _pump(tester, matchInfo());
    tester.view.physicalSize = const Size(1179, 2556);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.resetViewInsets);
    tester.view.viewInsets = const FakeViewPadding(bottom: 336 * 3);
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    final field = tester.getRect(find.byType(TextField));
    expect(field.bottom, lessThan(852 - 336));
    expect(field.top, greaterThan(0));
  });

  testWidgets('the close button stays below the status bar while the keyboard '
      'is up', (tester) async {
    await _pump(tester, matchInfo());
    tester.view.physicalSize = const Size(1179, 2556);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.resetViewInsets);
    addTearDown(tester.view.resetPadding);
    // 상태 표시줄(위 59)과 키보드(아래 336)가 함께 있는 393 x 852 폰.
    tester.view.padding = const FakeViewPadding(top: 59 * 3);
    tester.view.viewInsets = const FakeViewPadding(bottom: 336 * 3);
    await tester.pumpAndSettle();

    final close = tester.getRect(find.bySemanticsLabel('닫기'));
    expect(close.top, greaterThanOrEqualTo(59));
  });

  testWidgets('a small phone scrolls the focused input above the keyboard', (
    tester,
  ) async {
    await _pump(tester, matchInfo());
    tester.view.physicalSize = const Size(1080, 1920);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.resetViewInsets);
    tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 3);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(TextField));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(
      tester.getRect(find.byType(TextField)).bottom,
      lessThanOrEqualTo(640 - 260),
    );
  });

  testWidgets('the received-proposal button opens the terms screen', (
    tester,
  ) async {
    final env = await _pump(tester, matchInfo(collaborationId: 'collab-9'));

    await tester.tap(find.text('받은 제안 보기 · 1건'));
    await tester.pumpAndSettle();

    expect(env.opened, ['/collaborations/collab-9/terms']);
    expect(env.results, [MatchSheetResult.moved]);
    expect(find.text('서로를 골랐어요.'), findsNothing);
  });

  testWidgets('the close button closes the sheet', (tester) async {
    final env = await _pump(tester, matchInfo());

    await tester.tap(find.bySemanticsLabel('닫기'));
    await tester.pumpAndSettle();

    expect(find.text('서로를 골랐어요.'), findsNothing);
    expect(env.results, [MatchSheetResult.dismissed]);
  });

  testWidgets('tapping outside the sheet closes it', (tester) async {
    final env = await _pump(tester, matchInfo());

    await tester.tapAt(const Offset(195, 40));
    await tester.pumpAndSettle();

    expect(find.text('서로를 골랐어요.'), findsNothing);
    expect(env.results, [MatchSheetResult.dismissed]);
  });

  testWidgets('dragging the sheet down closes it', (tester) async {
    final env = await _pump(tester, matchInfo());

    await tester.fling(find.text('서로를 골랐어요.'), const Offset(0, 600), 1500);
    await tester.pumpAndSettle();

    expect(find.text('서로를 골랐어요.'), findsNothing);
    expect(env.results, [MatchSheetResult.dismissed]);
  });

  testWidgets('the two photos slide in from both sides and meet', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final router = GoRouter(
      initialLocation: '/start',
      routes: [
        GoRoute(
          path: '/start',
          builder: (context, state) => Scaffold(
            body: TextButton(
              onPressed: () => showMatchSheet(context, matchInfo()),
              child: const Text('open sheet'),
            ),
          ),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          chatRepositoryProvider.overrideWithValue(FakeChatRepository()),
        ],
        child: MaterialApp.router(routerConfig: router, theme: coraLightTheme),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('open sheet'));
    // 시트가 올라오는 도중(사진 움직임의 앞부분)에는 사진이 자리보다 바깥에 있다.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    final earlyLeft = tester.getRect(find.byType(ClipOval).first);
    final earlyRight = tester.getRect(find.byType(ClipOval).at(1));
    await tester.pumpAndSettle();
    final left = tester.getRect(find.byType(ClipOval).first);
    final right = tester.getRect(find.byType(ClipOval).at(1));

    expect(earlyLeft.left, lessThan(left.left));
    expect(earlyRight.left, greaterThan(right.left));
    // 다 들어오면 지름 96의 두 사진이 168 폭 안에서 24만큼 겹친다(왼쪽 0..96, 오른쪽 72..168).
    expect(left.width, 96);
    expect(right.width, 96);
    expect(right.left - left.left, 72);
  });

  testWidgets('the dark sheet uses the canvas dark surface', (tester) async {
    await _pump(tester, matchInfo(), theme: coraDarkTheme);

    expect(find.text('서로를 골랐어요.'), findsOneWidget);
    final colors = find
        .ancestor(
          of: find.text('서로를 골랐어요.'),
          matching: find.byType(DecoratedBox),
        )
        .evaluate()
        .map((e) => (e.widget as DecoratedBox).decoration)
        .whereType<BoxDecoration>()
        .map((d) => d.color);
    // 시트의 바탕은 캔버스 DarkMatch의 #0F1012이고, 시트 안에서 칠한다.
    expect(colors, contains(const Color(0xFF0F1012)));
  });
}

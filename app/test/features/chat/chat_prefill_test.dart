import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/chat/domain/chat_repository.dart';
import 'package:cora/features/chat/domain/realtime_connection.dart';
import 'package:cora/features/chat/presentation/pages/chat_thread_page.dart';
import 'package:cora/features/chat/presentation/viewmodels/chat_thread_view_model.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'chat_fixtures.dart';
import 'chat_harness.dart' show pumpChatApp;

const _roomId = 'room-1';
const _greeting = '안녕하세요, 지난 협업 즐거웠어요. 다시 함께하고 싶어요.';

FakeChatRepository _chat() => FakeChatRepository(
  details: {_roomId: roomDetail(id: _roomId)},
  messages: {
    _roomId: [message(seq: 1)],
  },
);

ProviderContainer _container(FakeChatRepository chat) {
  final container = ProviderContainer(
    overrides: [
      chatRepositoryProvider.overrideWithValue(chat),
      realtimeConnectionProvider.overrideWithValue(FakeRealtimeConnection()),
    ],
  );
  addTearDown(container.dispose);
  container.listen(chatThreadViewModelProvider(_roomId), (_, _) {});
  return container;
}

ChatThreadViewModel _vm(ProviderContainer c) =>
    c.read(chatThreadViewModelProvider(_roomId).notifier);
ChatThreadState _state(ProviderContainer c) =>
    c.read(chatThreadViewModelProvider(_roomId)).requireValue;

Future<FakeChatRepository> _pumpPage(
  WidgetTester tester, {
  String? prefill,
  FakeChatRepository? chat,
}) async {
  useCanvasPhone(tester);
  final fake = chat ?? _chat();
  final router = GoRouter(
    initialLocation: AppRoutes.chat(_roomId),
    routes: [
      GoRoute(
        path: AppRoutes.chatPattern,
        builder: (context, state) => ChatThreadPage(
          conversationId: state.pathParameters['id']!,
          prefill: prefill,
        ),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        chatRepositoryProvider.overrideWithValue(fake),
        realtimeConnectionProvider.overrideWithValue(FakeRealtimeConnection()),
      ],
      child: MaterialApp.router(routerConfig: router, theme: coraLightTheme),
    ),
  );
  await tester.pumpAndSettle();
  return fake;
}

String _composerText(WidgetTester tester) =>
    tester.widget<TextField>(find.byType(TextField)).controller!.text;

void main() {
  setUpAll(loadAppFonts);

  group('prefillDraft', () {
    test('puts the text in an empty composer without sending it', () async {
      final chat = _chat();
      final c = _container(chat);
      await c.read(chatThreadViewModelProvider(_roomId).future);

      _vm(c).prefillDraft(_greeting);

      expect(_state(c).prefill?.text, _greeting);
      expect(_state(c).replaceDraftWith, isNull);
      expect(chat.sends, isEmpty);
    });

    test('asks before replacing a draft that is being typed', () async {
      final c = _container(_chat());
      await c.read(chatThreadViewModelProvider(_roomId).future);
      _vm(c).composerChanged('먼저 쓰던 글');

      _vm(c).prefillDraft(_greeting);

      expect(_state(c).prefill, isNull);
      expect(_state(c).replaceDraftWith, _greeting);
    });

    test(
      'replaces the draft once confirmed and keeps it when cancelled',
      () async {
        final c = _container(_chat());
        await c.read(chatThreadViewModelProvider(_roomId).future);
        _vm(c).composerChanged('먼저 쓰던 글');
        _vm(c).prefillDraft(_greeting);

        _vm(c).cancelReplaceDraft();
        expect(_state(c).replaceDraftWith, isNull);
        expect(_state(c).prefill, isNull);

        _vm(c).prefillDraft(_greeting);
        _vm(c).confirmReplaceDraft();
        expect(_state(c).replaceDraftWith, isNull);
        expect(_state(c).prefill?.text, _greeting);
      },
    );

    test('treats a blank composer as empty', () async {
      final c = _container(_chat());
      await c.read(chatThreadViewModelProvider(_roomId).future);
      _vm(c).composerChanged('   ');

      _vm(c).prefillDraft(_greeting);

      expect(_state(c).prefill?.text, _greeting);
    });

    test('waits for the room to load when asked too early', () async {
      final c = _container(_chat());

      _vm(c).prefillDraft(_greeting);
      await c.read(chatThreadViewModelProvider(_roomId).future);

      expect(_state(c).prefill?.text, _greeting);
    });

    test(
      'gives a new serial each time so the same text can go in again',
      () async {
        final c = _container(_chat());
        await c.read(chatThreadViewModelProvider(_roomId).future);

        _vm(c).prefillDraft(_greeting);
        final first = _state(c).prefill!.serial;
        _vm(c).composerChanged('');
        _vm(c).prefillDraft(_greeting);

        expect(_state(c).prefill!.serial, greaterThan(first));
      },
    );
  });

  group('the composer', () {
    testWidgets(
      'opens with the text from the route in the box and sends nothing',
      (tester) async {
        final chat = await _pumpPage(tester, prefill: _greeting);

        expect(_composerText(tester), _greeting);
        expect(chat.sends, isEmpty);
      },
    );

    testWidgets(
      'asks before replacing what is being typed and replaces on 바꾸기',
      (tester) async {
        await _pumpPage(tester);
        await tester.enterText(find.byType(TextField), '먼저 쓰던 글');
        final element = tester.element(find.byType(ChatThreadPage));
        ProviderScope.containerOf(element)
            .read(chatThreadViewModelProvider(_roomId).notifier)
            .prefillDraft(_greeting);
        await tester.pumpAndSettle();

        expect(find.text('입력 중인 글을 바꿀까요?'), findsOneWidget);
        expect(find.text('바꾸기'), findsOneWidget);
        expect(find.text('취소'), findsOneWidget);
        // 묻는 동안 입력란은 그대로다.
        expect(_composerText(tester), '먼저 쓰던 글');

        await tester.tap(find.text('바꾸기'));
        await tester.pumpAndSettle();

        expect(_composerText(tester), _greeting);
        expect(find.text('입력 중인 글을 바꿀까요?'), findsNothing);
      },
    );

    testWidgets('keeps what is being typed on 취소', (tester) async {
      await _pumpPage(tester);
      await tester.enterText(find.byType(TextField), '먼저 쓰던 글');
      final element = tester.element(find.byType(ChatThreadPage));
      ProviderScope.containerOf(element)
          .read(chatThreadViewModelProvider(_roomId).notifier)
          .prefillDraft(_greeting);
      await tester.pumpAndSettle();

      await tester.tap(find.text('취소'));
      await tester.pumpAndSettle();

      expect(_composerText(tester), '먼저 쓰던 글');
    });

    testWidgets('does not ask after the draft was sent', (tester) async {
      final chat = await _pumpPage(tester);
      await tester.enterText(find.byType(TextField), '보낼 글');
      await tester.tap(find.bySemanticsLabel('보내기'));
      await tester.pumpAndSettle();
      expect(chat.sends, hasLength(1));
      final element = tester.element(find.byType(ChatThreadPage));

      ProviderScope.containerOf(element)
          .read(chatThreadViewModelProvider(_roomId).notifier)
          .prefillDraft(_greeting);
      await tester.pumpAndSettle();

      expect(find.text('입력 중인 글을 바꿀까요?'), findsNothing);
      expect(_composerText(tester), _greeting);
    });
  });

  testWidgets('the app chat route hands the extra text to the composer', (
    tester,
  ) async {
    final chat = _chat();
    await pumpChatApp(tester, chat: chat);

    routerOf(tester).push(AppRoutes.chat(_roomId), extra: _greeting);
    await tester.pumpAndSettle();

    expect(_composerText(tester), _greeting);
    expect(chat.sends, isEmpty);
  });
}

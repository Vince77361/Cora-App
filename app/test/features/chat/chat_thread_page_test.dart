import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/chat/domain/chat_repository.dart';
import 'package:cora/features/chat/domain/conversation.dart';
import 'package:cora/features/chat/domain/message.dart';
import 'package:cora/features/chat/domain/realtime_connection.dart';
import 'package:cora/features/chat/presentation/pages/chat_thread_page.dart';
import 'package:cora/features/chat/presentation/widgets/chat_composer.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart'
    show ContentFormat, OfferTerms, Reward, Voucher;
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/proposals/domain/offer_version.dart'
    show ProposalParty;
import 'package:cora/features/proposals/domain/proposal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../discovery/fake_discovery_repository.dart';
import '../proposals/fake_proposal_repository.dart';
import '../store_home/store_home_harness.dart' show topPath;
import 'chat_fixtures.dart';
import 'chat_harness.dart';

const _room = 'room-1';

const _storeTerms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(voucher: Voucher(name: '2인 식사권', value: 40000)),
);

FakeChatRepository _chat({
  ConversationDetail? detail,
  List<ChatMessage>? messages,
}) => FakeChatRepository(
  details: {_room: detail ?? roomDetail(id: _room, storeTerms: _storeTerms)},
  messages: {
    _room:
        messages ??
        [
          message(seq: 1),
          message(
            seq: 2,
            mine: true,
            text: '네, 가능해요. 대신 23일부터 시작하면 더 여유 있게 쓸 수 있어요.',
          ),
        ],
  },
);

Future<void> _open(
  WidgetTester tester,
  FakeChatRepository chat, {
  UserRole role = UserRole.creator,
  FakeRealtimeConnection? realtime,
  FakeDiscoveryRepository? discovery,
  FakeCollaborationRepository? collaborations,
  bool largeText = false,
  List<Override> overrides = const [],
}) async {
  await pumpChatApp(
    tester,
    role: role,
    overrides: overrides,
    chat: chat,
    realtime: realtime,
    discovery: discovery,
    collaborations: collaborations,
    smallPhoneLargeText: largeText,
  );
  await pushRoute(tester, AppRoutes.chat(_room));
}

/// 보이지 않는 묶음 문자(낱말 잇기, 줄바꿈 없는 공백)를 걷어 낸 글이 [text]인 Text.
Finder _plainText(String text) => find.byWidgetPredicate(
  (w) => w is Text && w.data != null && plainText(w.data!) == text,
);

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(find.byType(TextField), text);
  await tester.pump();
}

Future<void> _tapSend(WidgetTester tester) async {
  await tester.tap(find.bySemanticsLabel('보내기'));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the store offer reward line without a status line', (
    tester,
  ) async {
    final chat = _chat(
      detail: roomDetail(
        id: _room,
        kind: CollaborationKind.storeOffer,
        stage: ConversationStage.contracted,
        storeTerms: _storeTerms,
      ),
    );
    await _open(tester, chat);

    expect(find.textContaining('2인 식사권'), findsOneWidget);
    expect(find.textContaining('조건 버전'), findsNothing);
    // 가게 오퍼의 조건 주고받기는 대화방이 열리기 전에 끝난다.
    await tester.tap(find.textContaining('2인 식사권'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.chat(_room));
  });

  testWidgets(
    'a room without an offer head or store terms has no summary box',
    (tester) async {
      // 서버가 통합 2 전까지 내려 주는 브랜드 협업 방은 보상 조건이 없어 그냥 메시지 방으로 보인다. 조건 합의나 조건 수정
      // 제안으로 가는 길이 없다(입력란이 닫히는 것은 아래 시험이 본다).
      final chat = _chat(
        detail: roomDetail(id: _room, kind: CollaborationKind.other),
      );
      await _open(tester, chat);

      expect(find.text('모아 스튜디오'), findsOneWidget);
      expect(find.textContaining('주얼리를 먼저 7일'), findsOneWidget);
      expect(find.text('제안 보기'), findsNothing);
      expect(find.text('조건 수정 제안'), findsNothing);
      expect(topPath(tester), AppRoutes.chat(_room));
    },
  );

  testWidgets(
    'shows an open room that is not a store offer as closed with no composer',
    (tester) async {
      // 옛 브랜드 방은 목록에서 빠지지만 새 메시지 알림이 `/chats/:id`로 바로 연다. 열린 방이어도 글을 보낼 수 없다.
      final handle = tester.ensureSemantics();
      final chat = _chat(
        detail: roomDetail(
          id: _room,
          kind: CollaborationKind.other,
          status: ConversationStatus.open,
        ),
      );
      await _open(tester, chat);

      expect(find.text('대화가 종료됐어요.'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.text('메시지를 입력하세요'), findsNothing);
      expect(find.bySemanticsLabel('콘텐츠 카드 보내기'), findsNothing);
      expect(find.bySemanticsLabel('보내기'), findsNothing);
      handle.dispose();
    },
  );

  testWidgets(
    'shows the version summary and a link to the proposal in an offer room head',
    (tester) async {
      final handle = tester.ensureSemantics();
      final chat = _chat(detail: offerRoomDetail(id: _room));
      await _open(
        tester,
        chat,
        role: UserRole.store,
        overrides: [
          proposalRepositoryProvider.overrideWithValue(
            FakeProposalRepository(
              details: {'offer-1': proposalDetail(offerId: 'offer-1')},
            ),
          ),
        ],
      );

      // 머리는 기존 대로 상대 이름과 가게 이름, 아래 상자는 최신 판본 한 줄과 차례, `제안 보기`다.
      expect(find.text('하루 한 컵'), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(
        _plainText('판본 2 · 릴스 1편 · 최대 60,000원\n내가 응답할 차례'),
        findsOneWidget,
      );
      expect(find.text('제안 보기'), findsOneWidget);
      expect(find.text('메시지를 입력하세요'), findsOneWidget);

      await tester.tap(find.text('제안 보기'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.storeProposal('offer-1'));
      handle.dispose();
    },
  );

  testWidgets('shows the waiting line and opens the creator proposal', (
    tester,
  ) async {
    final chat = _chat(
      detail: offerRoomDetail(
        id: _room,
        myRole: ChatRole.creator,
        head: const OfferHead(
          version: 1,
          format: ContentFormat.cardNews,
          pieces: 1,
          maxCashBurden: 30000,
          myTurn: false,
        ),
      ),
    );
    await _open(
      tester,
      chat,
      overrides: [
        proposalRepositoryProvider.overrideWithValue(
          FakeProposalRepository(
            details: {
              'offer-1': proposalDetail(
                offerId: 'offer-1',
                myParty: ProposalParty.creator,
              ),
            },
          ),
        ),
      ],
    );

    expect(_plainText('판본 1 · 카드뉴스 1편 · 최대 30,000원\n상대 대기'), findsOneWidget);
    await tester.tap(find.text('제안 보기'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorProposal('offer-1'));
  });

  testWidgets('offers no terms change in an offer room', (tester) async {
    // 서버가 잘못 켜 보내도 오퍼 방에서는 조건을 바꾸는 길이 없다(R12). 판본은 제안 상세에서만 낸다.
    final chat = _chat(
      detail: offerRoomDetail(
        id: _room,
        myRole: ChatRole.creator,
        canSendContentCard: true,
      ),
    );
    await _open(tester, chat);

    await tester.tap(find.bySemanticsLabel('콘텐츠 카드 보내기'));
    await tester.pumpAndSettle();
    expect(find.text('내 콘텐츠 카드'), findsOneWidget);
    expect(find.text('조건 수정 제안'), findsNothing);

    await tester.tap(find.bySemanticsLabel('대화 관리'));
    await tester.pumpAndSettle();
    expect(find.text('조건 수정 제안'), findsNothing);
    expect(find.text('협의 그만두기'), findsNothing);
    expect(find.text('차단하기'), findsOneWidget);
  });

  testWidgets('has no attach button in an offer room without a content card', (
    tester,
  ) async {
    final chat = _chat(detail: offerRoomDetail(id: _room));
    await _open(tester, chat, role: UserRole.store);

    expect(find.bySemanticsLabel('콘텐츠 카드 보내기'), findsNothing);
  });

  testWidgets(
    'replaces the composer with an ended notice in a closed offer room',
    (tester) async {
      final chat = _chat(
        detail: offerRoomDetail(
          id: _room,
          status: ConversationStatus.closed,
          head: const OfferHead(
            version: 2,
            format: ContentFormat.reels,
            pieces: 1,
            maxCashBurden: 60000,
            myTurn: false,
          ),
        ),
        messages: [
          message(seq: 1),
          systemLine(seq: 2, text: '제안이 종료됐어요.'),
        ],
      );
      await _open(tester, chat, role: UserRole.store);

      expect(find.text('제안이 종료돼 대화를 보낼 수 없어요.'), findsOneWidget);
      expect(find.text('대화가 종료됐어요.'), findsNothing);
      expect(find.byType(TextField), findsNothing);
      // 서버 안내 줄은 그대로 보이고, 끝난 제안에는 차례 줄이 없다.
      expect(find.text('제안이 종료됐어요.'), findsOneWidget);
      expect(_plainText('판본 2 · 릴스 1편 · 최대 60,000원'), findsOneWidget);
      expect(find.textContaining('상대 대기'), findsNothing);
      expect(find.text('제안 보기'), findsOneWidget);
    },
  );

  testWidgets(
    'keeps the blocked notice for the side that blocked an offer room',
    (tester) async {
      final chat = _chat(
        detail: offerRoomDetail(
          id: _room,
          status: ConversationStatus.closed,
          blockedByMe: true,
        ),
      );
      await _open(tester, chat, role: UserRole.store);

      expect(find.text('차단한 대화예요.'), findsOneWidget);
      expect(find.text('제안이 종료돼 대화를 보낼 수 없어요.'), findsNothing);
    },
  );

  testWidgets('keeps the closed notice in a closed collaboration room', (
    tester,
  ) async {
    final chat = _chat(
      detail: roomDetail(
        id: _room,
        kind: CollaborationKind.storeOffer,
        stage: ConversationStage.contracted,
        status: ConversationStatus.closed,
        storeTerms: _storeTerms,
      ),
    );
    await _open(tester, chat, role: UserRole.store);

    expect(find.text('대화가 종료됐어요.'), findsOneWidget);
    expect(find.text('제안이 종료돼 대화를 보낼 수 없어요.'), findsNothing);
  });

  testWidgets('renders an offer room in the dark theme', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await _open(tester, _chat(detail: offerRoomDetail(id: _room)));

    expect(find.text('제안 보기'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('fits the offer room head at 1.3x text scale', (tester) async {
    await _open(
      tester,
      _chat(detail: offerRoomDetail(id: _room)),
      role: UserRole.store,
      largeText: true,
    );

    expect(find.text('제안 보기'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('shows a retry action on a failed bubble', (tester) async {
    final chat = _chat();
    await _open(tester, chat);
    chat.sendFailure = const ChatFailure.failed();

    await _type(tester, '안녕하세요');
    await _tapSend(tester);

    expect(find.text('안녕하세요'), findsOneWidget);
    expect(find.text('보내지 못했어요'), findsOneWidget);
    expect(find.text('다시 보내기'), findsOneWidget);

    // 네트워크가 돌아오고 다시 보낸다. 서버에는 한 번만 저장된다.
    chat.sendFailure = null;
    await tester.tap(find.text('다시 보내기'));
    await tester.pumpAndSettle();

    expect(find.text('보내지 못했어요'), findsNothing);
    expect(find.text('안녕하세요'), findsOneWidget);
    expect(chat.sends.map((s) => s.clientId).toSet(), hasLength(1));
    expect(chat.messages[_room]!.where((m) => m.text == '안녕하세요'), hasLength(1));
  });

  testWidgets('clears the input and shows my message right away', (
    tester,
  ) async {
    final chat = _chat();
    await _open(tester, chat);

    await _type(tester, '곧 보낼게요');
    await _tapSend(tester);

    expect(find.text('곧 보낼게요'), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '',
    );
    expect(chat.sends, hasLength(1));
  });

  testWidgets('shows a message the other side sends through the socket', (
    tester,
  ) async {
    final chat = _chat();
    final realtime = FakeRealtimeConnection();
    await _open(tester, chat, realtime: realtime);

    realtime.emit(
      MessageCreated(
        conversationId: _room,
        message: message(seq: 3, text: '방금 보냈어요'),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('방금 보냈어요'), findsOneWidget);
  });

  testWidgets('renders a content card and a system line', (tester) async {
    final chat = _chat(
      messages: [message(seq: 1), systemLine(seq: 2), cardMessage(seq: 3)],
    );
    await _open(tester, chat);

    expect(find.text('조건 버전 2를 크리에이터가 확인했어요.'), findsOneWidget);
    expect(find.text('콘텐츠 카드'), findsOneWidget);
    expect(find.text('이런 분위기로 찍을게요'), findsOneWidget);
  });

  testWidgets('puts a day divider where the Korean date changes', (
    tester,
  ) async {
    final chat = _chat(
      messages: [
        message(seq: 1, at: DateTime.utc(2026, 11, 10, 3)),
        message(seq: 2, at: DateTime.utc(2026, 11, 10, 14, 30)),
        message(seq: 3, at: DateTime.utc(2026, 11, 11, 3)),
      ],
    );
    await _open(tester, chat);

    // 10일 14:30 UTC는 한국 시간으로 11일 새벽이다.
    expect(find.text('11월 10일'), findsOneWidget);
    expect(find.text('11월 11일'), findsOneWidget);
  });

  testWidgets('starts a short thread right under the summary box', (
    tester,
  ) async {
    await _open(tester, _chat());

    final bar = tester.getBottomLeft(find.textContaining('2인 식사권'));
    final divider = tester.getTopLeft(find.text('11월 11일'));
    final bubble = tester.getTopLeft(find.textContaining('주얼리를 먼저 7일'));
    // 요약 상자 아래 간격 12와 목록 안쪽 14 뒤에 날짜 구분선이 온다(캔버스). 아래에 붙지 않는다.
    expect(divider.dy - bar.dy, lessThan(80));
    expect(bubble.dy, lessThan(divider.dy + 80));
    final screen =
        tester.view.physicalSize.height / tester.view.devicePixelRatio;
    expect(bubble.dy, lessThan(screen / 2));
  });

  testWidgets('opens a long thread at the newest message', (tester) async {
    final chat = _chat(
      messages: [
        for (var i = 1; i <= 40; i++)
          message(seq: i, mine: i.isEven, text: '메시지 번호 $i'),
      ],
    );
    await _open(tester, chat);

    expect(find.text('메시지 번호 40'), findsOneWidget);
    final screen =
        tester.view.physicalSize.height / tester.view.devicePixelRatio;
    expect(
      tester.getTopLeft(find.text('메시지 번호 40')).dy,
      greaterThan(screen / 2),
    );
    expect(find.text('메시지 번호 1'), findsNothing);
  });

  testWidgets('shows the empty room line', (tester) async {
    await _open(tester, _chat(messages: []));

    expect(find.text('첫 메시지를 보내 보세요.'), findsOneWidget);
  });

  testWidgets('the attach menu lists my content card for a creator', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    final chat = _chat();
    await _open(tester, chat);

    await tester.tap(find.bySemanticsLabel('콘텐츠 카드 보내기'));
    await tester.pumpAndSettle();
    expect(find.text('내 콘텐츠 카드'), findsOneWidget);
    expect(find.text('조건 수정 제안'), findsNothing);

    await tester.tap(find.text('내 콘텐츠 카드'));
    await tester.pumpAndSettle();

    expect(chat.sends.single.kind, MessageKind.contentCard);
    expect(find.text('내 콘텐츠 카드'), findsNothing);
    expect(find.text('이런 분위기로 찍을게요'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('toasts every time sending my content card fails', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    final chat = _chat()..sendFailure = const ChatFailure.failed();
    await _open(tester, chat);

    Future<void> sendCard() async {
      await tester.tap(find.bySemanticsLabel('콘텐츠 카드 보내기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('내 콘텐츠 카드'));
      await tester.pumpAndSettle();
    }

    await sendCard();
    // 토스트로만 뜨고 입력란 위 본문에는 남지 않는다.
    expect(find.text('콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    // 토스트의 아래 끝이 입력 줄의 위 끝보다 위라서 보내기 단추를 가리지 않는다.
    final toast = tester.getRect(
      find
          .ancestor(
            of: find.text('콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.'),
            matching: find.byType(Material),
          )
          .first,
    );
    expect(
      toast.bottom,
      lessThanOrEqualTo(tester.getRect(find.byType(ChatComposer)).top),
    );
    expect(
      find.descendant(
        of: find.byType(ChatThreadPage),
        matching: find.text('콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await sendCard();
    expect(find.text('콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    handle.dispose();
  });

  testWidgets('toasts every time changing the mute setting fails', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    final chat = _chat()..muteFailure = const ChatFailure.failed();
    await _open(tester, chat);

    Future<void> toggle() async {
      await tester.tap(find.bySemanticsLabel('대화 관리'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('알림 끄기'));
      await tester.pumpAndSettle();
    }

    await toggle();
    expect(find.text('알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(ChatThreadPage),
        matching: find.text('알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );

    await tester.pump(const Duration(seconds: 4));
    expect(find.text('알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await toggle();
    expect(find.text('알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    handle.dispose();
  });

  testWidgets('keeps the too-long line inline above the composer', (
    tester,
  ) async {
    await _open(tester, _chat());

    await _type(tester, '가' * 1001);

    // 글자 수 검증이라 토스트가 아니라 입력란 위에 그대로 둔다.
    expect(
      find.descendant(
        of: find.byType(ChatThreadPage),
        matching: find.text('1,000자까지 보낼 수 있어요.'),
      ),
      findsOneWidget,
    );
  });

  testWidgets(
    'tapping elsewhere closes the attach menu and still presses the button',
    (tester) async {
      final handle = tester.ensureSemantics();
      await _open(tester, _chat());

      await tester.tap(find.bySemanticsLabel('콘텐츠 카드 보내기'));
      await tester.pumpAndSettle();
      expect(find.text('내 콘텐츠 카드'), findsOneWidget);

      // 한 번 눌러 메뉴를 닫으면서 `대화 관리`도 연다.
      await tester.tap(find.bySemanticsLabel('대화 관리'));
      await tester.pumpAndSettle();
      expect(find.text('내 콘텐츠 카드'), findsNothing);
      expect(find.text('알림 끄기'), findsOneWidget);

      await tester.tap(find.text('닫기'));
      await tester.pumpAndSettle();
      // 더하기를 다시 누르면 열리고, 한 번 더 누르면 닫힌다.
      await tester.tap(find.bySemanticsLabel('콘텐츠 카드 보내기'));
      await tester.pumpAndSettle();
      expect(find.text('내 콘텐츠 카드'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('콘텐츠 카드 보내기'));
      await tester.pumpAndSettle();
      expect(find.text('내 콘텐츠 카드'), findsNothing);
      handle.dispose();
    },
  );

  testWidgets('has no attach button when there is nothing to attach', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    final chat = _chat(
      detail: roomDetail(
        id: _room,
        storeTerms: _storeTerms,
        stage: ConversationStage.contracted,
        canSendContentCard: false,
      ),
    );
    await _open(tester, chat);

    expect(find.bySemanticsLabel('콘텐츠 카드 보내기'), findsNothing);
    handle.dispose();
  });

  testWidgets('shows the count limit and turns the send button off', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    final chat = _chat();
    await _open(tester, chat);

    await _type(tester, '가' * 1001);
    expect(find.text('1,000자까지 보낼 수 있어요.'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('보내기'));
    await tester.pump();
    expect(chat.sends, isEmpty);

    await _type(tester, '가' * 1000);
    expect(find.text('1,000자까지 보낼 수 있어요.'), findsNothing);
    handle.dispose();
  });

  testWidgets('replaces the input in a blocked room', (tester) async {
    final chat = _chat(detail: roomDetail(id: _room, blockedByMe: true));
    await _open(tester, chat);

    expect(find.text('차단한 대화예요.'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
  });

  testWidgets('the menu turns the room notifications off and on', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    final chat = _chat();
    await _open(tester, chat);

    await tester.tap(find.bySemanticsLabel('대화 관리'));
    await tester.pumpAndSettle();
    expect(find.text('알림 끄기'), findsOneWidget);
    expect(find.text('닫기'), findsOneWidget);
    await tester.tap(find.text('알림 끄기'));
    await tester.pumpAndSettle();
    expect(chat.mutes.single.muted, isTrue);

    await tester.tap(find.bySemanticsLabel('대화 관리'));
    await tester.pumpAndSettle();
    expect(find.text('알림 켜기'), findsOneWidget);
    await tester.tap(find.text('닫기'));
    await tester.pumpAndSettle();
    expect(find.text('알림 켜기'), findsNothing);
    expect(chat.mutes, hasLength(1));
    handle.dispose();
  });

  testWidgets('shows a retry state when the room cannot be read', (
    tester,
  ) async {
    final chat = _chat()..failDetail = true;
    await _open(tester, chat);

    expect(find.text('대화방을 불러오지 못했어요'), findsOneWidget);
    chat.failDetail = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.textContaining('주얼리를 먼저 7일'), findsOneWidget);
  });

  testWidgets('renders in the dark theme', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await _open(tester, _chat());

    expect(find.textContaining('주얼리를 먼저 7일'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    final chat = _chat(
      messages: [
        message(seq: 1),
        message(seq: 2, mine: true, text: '아주 긴 말풍선 ' * 12),
        systemLine(seq: 3),
        cardMessage(seq: 4),
      ],
    );
    await _open(tester, chat, largeText: true);
    await tester.tap(find.byType(TextField));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.text('이런 분위기로 찍을게요'), findsOneWidget);
  });
}

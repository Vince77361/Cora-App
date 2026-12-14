import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_chat_tokens.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/theme/cora_toast_tokens.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../keep/presentation/keep_text.dart' show KeepTexts;
import '../../../production/presentation/widgets/draft_confirm_sheet.dart';
import '../../domain/conversation.dart';
import '../../domain/message.dart';
import '../chat_text.dart';
import '../chat_thread_rows.dart';
import '../viewmodels/chat_thread_view_model.dart';
import '../widgets/attach_sheet.dart';
import '../widgets/block_sheet.dart';
import '../widgets/chat_composer.dart';
import '../widgets/chat_glyphs.dart';
import '../widgets/chat_header.dart';
import '../widgets/content_card_bubble.dart';
import '../widgets/message_bubble.dart';
import '../widgets/report_sheet.dart';
import '../widgets/system_line.dart';
import '../widgets/thread_menu_sheet.dart';

/// D3 대화방(NChatThread / DarkNChatThread). 위에서부터 머리, 조건 요약 상자, 메시지(아래에서부터 쌓이고 위로 끝까지
/// 올리면 이전 50개), 입력 줄이다. 소켓이 새 메시지를 밀어 주고, 끊겼다 붙으면 빠진 번호를 서버에서 받아 메운다.
class ChatThreadPage extends ConsumerStatefulWidget {
  const ChatThreadPage({super.key, required this.conversationId, this.prefill});

  final String conversationId;

  /// 방을 열면서 입력란에 넣어 줄 글(보관함의 재협업 인사 글). 보내지는 않는다.
  final String? prefill;

  @override
  ConsumerState<ChatThreadPage> createState() => _ChatThreadPageState();
}

class _ChatThreadPageState extends ConsumerState<ChatThreadPage>
    with WidgetsBindingObserver {
  final _scroll = ScrollController();
  bool _attachOpen = false;

  /// 더하기 메뉴를 입력 줄 바로 위에 붙이고, 입력 줄 안을 누른 것은 밖 누르기로 세지 않기 위한 표지.
  final _composerLink = LayerLink();
  final _composerKey = GlobalKey();

  ChatThreadViewModel get _vm =>
      ref.read(chatThreadViewModelProvider(widget.conversationId).notifier);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scroll.addListener(_onScroll);
    // 화면이 앞에 있는 동안만 읽음으로 알린다.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _vm.setVisible(true);
      final prefill = widget.prefill;
      if (prefill != null) _vm.prefillDraft(prefill);
    });
  }

  /// 입력 중인 글이 있는데 새 글을 넣으라고 했을 때 묻는다.
  Future<void> _askReplaceDraft() async {
    final replace = await showDraftConfirmSheet(
      context,
      message: KeepTexts.replaceDraftTitle,
      yes: KeepTexts.replaceDraft,
      no: KeepTexts.cancel,
    );
    if (!mounted) return;
    if (replace == true) {
      _vm.confirmReplaceDraft();
    } else {
      _vm.cancelReplaceDraft();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _vm.setVisible(state == AppLifecycleState.resumed);
  }

  /// 위로 끝에 가까워지면 이전 메시지를 더 읽는다(목록이 뒤집혀 있어 맨 위가 `maxScrollExtent`다).
  void _onScroll() {
    if (!_scroll.hasClients) return;
    final position = _scroll.position;
    if (position.pixels >= position.maxScrollExtent - 160) {
      _vm.loadOlder();
    }
  }

  void _toBottom() {
    if (!_scroll.hasClients) return;
    _scroll.animateTo(
      0,
      duration: const Duration(milliseconds: 200),
      curve: Curves.easeOut,
    );
  }

  Future<void> _openMenu(ChatThreadState state) async {
    setState(() => _attachOpen = false);
    final detail = state.detail;
    final action = await showThreadMenuSheet(
      context,
      muted: detail.muted,
      canBlock: !detail.blockedByMe,
    );
    if (!mounted || action == null) return;
    switch (action) {
      case ThreadMenuAction.toggleMute:
        await _vm.toggleMute();
      case ThreadMenuAction.block:
        await showBlockSheet(
          context,
          name: detail.counterpartName,
          onConfirm: _vm.block,
        );
      case ThreadMenuAction.report:
        final sent = await showReportSheet(context, onSubmit: _vm.report);
        if (sent == true && mounted) _toast(ChatTexts.reportDone);
    }
  }

  /// 캔버스 밖: 신고를 접수한 뒤 잠깐 보이는 알림. 입력란 자리가 닫힌 방에서도 보이게 SnackBar로 띄운다.
  void _toast(String text) {
    final c = context.colors;
    final messenger = ScaffoldMessenger.of(context);
    messenger
      ..clearSnackBars()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          // 입력 줄(보내기 버튼) 위에 뜨게 띄운다.
          margin: const EdgeInsets.fromLTRB(
            16,
            0,
            16,
            CoraChatTokens.toastBottomMargin,
          ),
          backgroundColor: c.text,
          duration: const Duration(seconds: 3),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(CoraRadius.pill),
          ),
          content: Text(
            text,
            textAlign: TextAlign.center,
            style: CoraTextStyles.bodySmall.copyWith(color: c.background),
          ),
        ),
      );
  }

  Future<void> _sendContentCard() async {
    setState(() => _attachOpen = false);
    final sent = await _vm.sendContentCard();
    if (sent && mounted) _toBottom();
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(chatThreadViewModelProvider(widget.conversationId));
    ref.listen(chatThreadViewModelProvider(widget.conversationId), (
      previous,
      next,
    ) {
      if (next.value?.replaceDraftWith != null &&
          previous?.value?.replaceDraftWith == null) {
        _askReplaceDraft();
      }
      // 카드 보내기·알림 설정 실패는 토스트로 띄운다. 뷰모델이 시도를 시작할 때 notice를 비우므로 같은 실패가 또 나도 매번 뜬다.
      final notice = next.value?.notice;
      if (notice != null && notice != previous?.value?.notice) {
        // 입력 줄(보내기 단추)을 가리지 않게 옛 채팅 알림과 같은 높이로 띄운다.
        showCoraToast(
          context,
          notice,
          bottomOffset:
              CoraChatTokens.toastBottomMargin - CoraToastTokens.baseBottom,
        );
      }
    });
    final c = context.colors;
    return Scaffold(
      backgroundColor: c.background,
      body: switch (async) {
        AsyncData(:final value) => _body(context, value),
        AsyncError() => SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _PlainBack(onBack: () => context.pop()),
              CoraStateView.loadFailed(
                title: ChatTexts.threadLoadFailed,
                onRetry: () => ref.invalidate(
                  chatThreadViewModelProvider(widget.conversationId),
                ),
              ),
            ],
          ),
        ),
        _ => SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _PlainBack(onBack: () => context.pop()),
              const CoraStateView.loading(),
            ],
          ),
        ),
      },
    );
  }

  Widget _body(BuildContext context, ChatThreadState state) {
    final detail = state.detail;
    final closedText = _closedText(detail);
    final canAttach = closedText == null && detail.canSendContentCard;
    return Stack(
      children: [
        SafeArea(
          bottom: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ChatHeader(
                detail: detail,
                onBack: () => context.pop(),
                onMenu: () => _openMenu(state),
              ),
              _terms(context, state),
              const SizedBox(height: 12),
              Expanded(child: _messages(state)),
              // 캔버스는 목록이 입력 줄 위 10에서 끝난다.
              const SizedBox(height: 10),
              CompositedTransformTarget(
                link: _composerLink,
                child: ChatComposer(
                  key: _composerKey,
                  closedText: closedText,
                  attachOpen: _attachOpen,
                  onAttach: canAttach
                      ? () => setState(() => _attachOpen = !_attachOpen)
                      : null,
                  onTextChanged: _vm.composerChanged,
                  prefillText: state.prefill?.text,
                  prefillSerial: state.prefill?.serial ?? 0,
                  onSend: (text) {
                    _vm.send(text);
                    _toBottom();
                  },
                ),
              ),
            ],
          ),
        ),
        if (_attachOpen) ...[
          // 메뉴 밖을 누르면 닫힌다. 누른 곳의 버튼(머리의 `대화 관리` 등)은 그대로 눌리도록 누름을 막지 않고 듣기만
          // 한다. 입력 줄 안(더하기 버튼)은 닫기로 세지 않아서 그 버튼이 열고 닫는다.
          Positioned.fill(
            child: Listener(
              behavior: HitTestBehavior.translucent,
              onPointerDown: (event) {
                if (!_insideComposer(event.position)) {
                  setState(() => _attachOpen = false);
                }
              },
            ),
          ),
          // 캔버스는 메뉴 아래가 입력 줄 위 6이다. 입력란이 늘어나도 입력 줄 위에 붙어 있게 입력 줄을 따라간다.
          CompositedTransformFollower(
            link: _composerLink,
            targetAnchor: Alignment.topLeft,
            followerAnchor: Alignment.bottomLeft,
            offset: const Offset(12, -6),
            child: AttachMenu(
              onContentCard: detail.canSendContentCard
                  ? _sendContentCard
                  : null,
            ),
          ),
        ],
      ],
    );
  }

  bool _insideComposer(Offset global) {
    final box = _composerKey.currentContext?.findRenderObject();
    if (box is! RenderBox || !box.attached) return false;
    return (box.localToGlobal(Offset.zero) & box.size).contains(global);
  }

  /// 머리 아래 조건 요약 상자. 제안 단계 오퍼 방은 판본 요약, 수락된 오퍼의 방은 보상 줄이다. 둘 다 없는 방(서버가
  /// 통합 2 전까지 내려 주는 브랜드 방 등)은 상자가 없다. 가게 오퍼의 판본 주고받기는 제안 상세가 맡아 상자를 눌러
  /// 여는 곳이 없다.
  Widget _terms(BuildContext context, ChatThreadState state) {
    final d = state.detail;
    final head = d.offerHead;
    final offerId = d.offerId;
    if (head != null && offerId != null) return _offerHead(d, head, offerId);
    final storeTerms = d.storeTerms;
    if (storeTerms == null) return const SizedBox.shrink();
    return ChatTermsBar(summary: storeHeaderLine(storeTerms));
  }

  /// 제안 단계 오퍼 방의 머리 상자: 최신 판본 한 줄, 차례 한 줄, `제안 보기`(제안 상세로). 조건을 바꾸는 버튼은
  /// 없다(R12). 끝난 제안의 방은 차례가 없어 차례 줄을 두지 않는다.
  Widget _offerHead(ConversationDetail d, OfferHead head, String offerId) {
    final ended = d.status == ConversationStatus.closed;
    return ChatTermsBar(
      summary: offerHeadSummary(head),
      status: ended ? null : offerHeadStatus(head),
      actionLabel: ChatTexts.viewProposal,
      onAction: () => context.push(
        d.myRole == ChatRole.commissioner
            ? AppRoutes.storeProposal(offerId)
            : AppRoutes.creatorProposal(offerId),
      ),
    );
  }

  Widget _messages(ChatThreadState state) {
    if (state.isEmpty) {
      return Center(
        child: Text(
          ChatTexts.emptyRoom,
          style: CoraTextStyles.bodySmall.copyWith(
            color: context.colors.textSecondary,
          ),
        ),
      );
    }
    // 목록을 뒤집어 열면 맨 아래(최신)에 붙는다. 그래서 가장 새 줄이 0번이다. 메시지가 영역을 다 채우지 못하는
    // 짧은 대화는 캔버스처럼 요약 상자 바로 아래(위)에서 시작하도록, 내용 높이만큼만 차지하는 목록(`shrinkWrap`)을
    // 위쪽 정렬로 둔다. 긴 대화는 영역을 가득 채우고 최신 메시지에서 열린다.
    final items = threadRows(state.messages, state.pending).reversed.toList();
    return Align(
      alignment: Alignment.topCenter,
      child: ListView.builder(
        controller: _scroll,
        reverse: true,
        shrinkWrap: true,
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        itemCount: items.length,
        itemBuilder: (context, index) {
          final row = items[index];
          // 줄 사이 간격 10. 가장 오래된 줄(맨 위) 위에는 두지 않는다.
          final top = index == items.length - 1 ? 0.0 : 10.0;
          return Padding(
            key: ValueKey(switch (row) {
              DayRow(:final at) => 'day-${at.millisecondsSinceEpoch}',
              MessageRow(:final message) => message.clientId,
            }),
            padding: EdgeInsets.only(top: top),
            child: switch (row) {
              DayRow(:final at) => DayDivider(text: dayDivider(at)),
              MessageRow(:final message) => _message(message),
            },
          );
        },
      ),
    );
  }

  Widget _message(ChatMessage m) => switch (m.kind) {
    MessageKind.system => SystemLine(text: m.text ?? ''),
    MessageKind.contentCard => ContentCardBubble(message: m),
    MessageKind.text => MessageBubble(
      message: m,
      onRetry: () => _vm.retry(m.clientId),
    ),
  };

  /// 입력란 자리에 대신 놓일 안내. 글을 보낼 수 있으면 null이다.
  String? _closedText(ConversationDetail d) {
    if (d.blockedByMe) return ChatTexts.composerBlocked;
    // 옛 브랜드 방은 목록에서 빠지지만 새 메시지 알림(`/chats/:id`)으로는 열릴 수 있다. 그 협업을 이어 갈 화면이
    // 없으므로 열린 방이어도 글을 보낼 수 없는 닫힌 방으로 둔다.
    if (!d.isStoreOffer) return ChatTexts.closed;
    return switch (d.status) {
      ConversationStatus.open => null,
      // 협업 없이 닫힌 오퍼 방은 제안이 끝난 방이다. 차단으로 닫혔어도 차단당한 쪽에는 같은 말만 보인다(닫힌 까닭은
      // 서버가 보내지 않는다).
      ConversationStatus.closed =>
        d.isOfferRoom ? ChatTexts.composerOfferEnded : ChatTexts.closed,
      // 메시지 요청 방(브랜드 캠페인의 것)은 목록에서 버린다. 알림 등으로 열려도 글을 보낼 수 없는 방으로 둔다.
      ConversationStatus.requested ||
      ConversationStatus.declined => ChatTexts.closed,
    };
  }
}

/// 대화방을 읽는 동안과 읽지 못했을 때의 뒤로 가기(머리가 없어서 글자색 `text`의 `<`만 있다).
class _PlainBack extends StatelessWidget {
  const _PlainBack({required this.onBack});

  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(8, 10, 8, 10),
    child: Align(
      alignment: Alignment.centerLeft,
      child: ChatIconButton(
        label: ChatTexts.back,
        onTap: onBack,
        child: ChatGlyphIcon(
          ChatGlyph.chevronBack,
          size: 24,
          color: context.colors.text,
        ),
      ),
    ),
  );
}

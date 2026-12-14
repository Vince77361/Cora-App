import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/fine_print_notice.dart';
import '../../../collaboration/domain/collaboration.dart';
import '../../../store_home/presentation/viewmodels/store_home_view_model.dart';
import '../../../instagram_connect/presentation/viewmodels/instagram_connect_view_model.dart';
import '../../../offer_terms/domain/offer_terms.dart';
import '../../../offer_terms/domain/proposal_draft.dart';
import '../../../offer_terms/presentation/offer_terms_text.dart';
import '../../../offer_terms/presentation/pages/reward_budget_page.dart';
import '../../../offer_terms/presentation/pages/review_send_page.dart';
import '../../../offer_terms/presentation/widgets/terms_summary.dart';
import '../../../server_config/presentation/viewmodels/server_config_view_model.dart';
import '../../domain/offer_version.dart';
import '../../domain/proposal.dart';
import '../../domain/proposal_repository.dart';
import '../counter_proposal_text.dart';
import '../open_contract.dart';
import '../proposal_text.dart';
import '../viewmodels/proposal_detail_view_model.dart';
import '../viewmodels/proposals_view_model.dart';
import '../widgets/cancel_offer_sheet.dart';
import '../widgets/end_reason_sheet.dart';

/// 제안 상세(캔버스에 없다. F2 `보내기 전 검토`의 줄 구성과 공용 위젯을 따른다). 머리는 `판본 {n}`이고, 받는 사람
/// 카드와 조건 줄 여덟 개에 크리에이터가 쓴 판본이면 `아이디어`·`표현 원칙`·`시리즈` 줄이 더해진다. 앞 판본과 달라진
/// 줄에는 `바뀜` 표지가 붙는다.
///
/// 내가 응답할 차례에는 `이 판본 수락`과 고쳐서 답하기·끝내기가, 상대를 기다릴 때는 `제안 취소`가 있고, 끝난
/// 제안에는 버튼이 없다. 끝내는 버튼은 사유 시트를 연다.
class ProposalDetailPage extends ConsumerStatefulWidget {
  const ProposalDetailPage({
    super.key,
    required this.offerId,
    required this.party,
  });

  final String offerId;

  /// 이 화면을 쓰는 쪽(경로가 정한다). 뒤로 가는 곳과 답하는 길이 다르다.
  final ProposalParty party;

  static String title(int version) => '판본 $version';
  static const acceptLabel = '이 판본 수락';
  static const replyLabel = '고쳐서 다시 보내기';
  static const endLabel = '제안 종료';
  static const counterLabel = '내 방식으로 제안';
  static const declineLabel = '거절';
  static const cancelLabel = '제안 취소';
  static const acceptedTitle = '수락했어요.';
  static const acceptedBody = '광고주가 결제하면 알려드릴게요.';
  static const confirm = '확인';
  static const senderLabel = '보낸 사람';
  static const ideaLabel = '아이디어';
  static const principlesLabel = '표현 원칙';
  static const seriesLabel = '시리즈';

  /// 설계 2026-11-25 5.3 [제안]: 이 제안의 대화방을 연다.
  static const chatLabel = '대화하기';

  /// 캔버스에 없는 상태의 문구.
  static const sent = '제안을 보냈어요.';
  static const notFound = '제안을 찾을 수 없어요.';
  static const loadFailed = '제안을 불러오지 못했어요.';

  @override
  ConsumerState<ProposalDetailPage> createState() => _ProposalDetailPageState();
}

class _ProposalDetailPageState extends ConsumerState<ProposalDetailPage> {
  bool get _store => widget.party == ProposalParty.store;

  ProposalDetailViewModel get _vm =>
      ref.read(proposalDetailViewModelProvider(widget.offerId).notifier);

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(
        _store ? AppRoutes.storeProposals : AppRoutes.creatorProposals,
      );
    }
  }

  /// `이 판본 수락`. 사장님은 결제 화면(결제할 것이 없으면 진행 화면)으로 가고, 크리에이터는 안내를 보인다.
  Future<void> _accept() async {
    final collaborationId = await _vm.accept();
    if (!mounted || !_store || collaborationId == null) return;
    await openStoreContract(context, ref, collaborationId);
  }

  Future<void> _end(String title) async {
    final reason = await showEndReasonSheet(context, title: title);
    if (reason == null || !mounted) return;
    await _vm.end(reason);
  }

  /// 사장님: 최신 판본 조건에서 F1을 열어 다음 판본을 만든다. F2의 마지막 버튼이 [_sendReply]를 부른다.
  void _reply(ProposalDetail detail) {
    final target = ReplyTarget(
      offerId: detail.offerId,
      counterpartName: detail.counterpart.name,
      nextVersion: detail.latest.number + 1,
      start: detail.latest.terms,
    );
    Navigator.of(context, rootNavigator: true).push(
      CoraTransitions.push(
        RewardBudgetPage(
          target: target,
          onSend: _sendReply,
          recipientPhotoUrl: detail.counterpart.photoUrl,
          failureMessage: proposalReplyFailed,
        ),
      ).createRoute(context),
    );
  }

  Future<void> _sendReply(OfferTerms terms) async {
    await _vm.reply(terms);
    if (!mounted) return;
    ref.read(proposalsNoticeProvider.notifier).show(ProposalDetailPage.sent);
    // F1·F2가 위에 떠 있어서 제안함으로 가며 함께 닫는다.
    context.go(AppRoutes.storeProposals);
  }

  /// 크리에이터: 가게의 열린 제안에 내 방식으로 다음 판본을 낸다(F6). F6이 열린 제안과 최신 판본 조건을 읽는다.
  Future<void> _counter(ProposalDetail detail) async {
    await context.push(AppRoutes.creatorStoreProposal(detail.storeId));
    if (mounted) await _vm.reload();
  }

  Future<void> _connectInstagram() async {
    await context.push(AppRoutes.creatorInstagram);
    // 연동하고 돌아오면 서버가 `needsInstagram`을 바꾸므로 다시 읽는다.
    ref.invalidate(instagramConnectViewModelProvider);
    if (mounted) await _vm.reload();
  }

  /// 합의한 제안의 계약 화면: 크리에이터는 협업(A7), 사장님은 결제 전이면 결제(A8), 아니면 진행 화면이다(F3 줄과 같다).
  /// 돌아오면 결제하거나 취소했을 수 있어 다시 읽는다.
  Future<void> _openContract(ProposalDetail detail) async {
    final id = detail.collaborationId;
    if (id == null) return;
    if (_store) {
      await openStoreContract(context, ref, id);
    } else {
      await context.push(AppRoutes.creatorCollaboration(id));
    }
    if (mounted) await _vm.reload();
  }

  /// 결제 전 오퍼의 `오퍼 취소`: 옛 홈의 취소 시트(확인 단계 포함)를 연다.
  Future<void> _cancelOffer(ProposalDetail detail) {
    // 결제까지 남은 날은 홈이 읽어 둔 보낸 오퍼 줄에 있다. 홈을 아직 못 읽었으면 날짜 없이 연다.
    final sent = ref.read(storeHomeViewModelProvider).value?.sentOffers;
    final days = sent
        ?.where((o) => o.id == detail.offerId)
        .map((o) => o.paymentDaysLeft)
        .firstOrNull;
    return showCancelOfferSheet(
      context,
      detail: detail,
      onCancel: _vm.cancelOffer,
      paymentDaysLeft: days,
    );
  }

  /// `대화하기`: 이 제안의 대화방(D3)을 연다. 돌아오면 그사이 방에서 판본이 오갔을 수 있어 다시 읽는다.
  Future<void> _openChat() async {
    final conversationId = await _vm.openConversation();
    if (!mounted || conversationId == null) return;
    await context.push(AppRoutes.chat(conversationId));
    if (mounted) await _vm.reload();
  }

  /// 크리에이터가 수락한 뒤의 `확인`: 협업 화면(A7)으로 간다.
  void _openCollaboration(String? collaborationId) {
    if (collaborationId == null) {
      _back();
      return;
    }
    context.pushReplacement(AppRoutes.creatorCollaboration(collaborationId));
  }

  @override
  Widget build(BuildContext context) {
    final provider = proposalDetailViewModelProvider(widget.offerId);
    final async = ref.watch(provider);
    final version = async.value?.detail.latest.number;
    final Widget body = switch (async) {
      AsyncData(:final value) => _body(value),
      AsyncError(:final error) => CoraStateView.loadFailed(
        title: error is ProposalFailure && error.notFound
            ? ProposalDetailPage.notFound
            : ProposalDetailPage.loadFailed,
        onRetry: () => ref.invalidate(provider),
      ),
      _ => const CoraStateView.loading(),
    };
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(
              title: version == null ? null : ProposalDetailPage.title(version),
              onBack: _back,
              extent: 64,
            ),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }

  Widget _body(ProposalDetailState state) {
    final stale = state.staleVersion;
    if (stale != null) {
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: CoraStateView.staleVersion(
          version: stale,
          onOpen: _vm.viewLatestVersion,
        ),
      );
    }
    if (state.accepted) {
      return _AcceptedPanel(
        onConfirm: () => _openCollaboration(state.acceptedCollaborationId),
      );
    }
    return _Loaded(
      state: state,
      // 어느 쪽인지는 서버가 말해 준 값을 따른다(경로와 같다).
      store: state.detail.myParty == ProposalParty.store,
      onAccept: _accept,
      onReply: () => _reply(state.detail),
      onCounter: () => _counter(state.detail),
      onConnect: _connectInstagram,
      onEnd: _end,
      onOpenContract: () => _openContract(state.detail),
      onCancelOffer: () => _cancelOffer(state.detail),
      onChat: _openChat,
    );
  }
}

/// 합의한 제안의 계약이 취소나 환불로 닫혔다.
bool _contractClosed(CollaborationStage? stage) =>
    stage == CollaborationStage.cancelled ||
    stage == CollaborationStage.refunded;

/// 끝난 제안의 맨 위 한 줄(캔버스 밖). 상대 대기 제안의 `상대가 봤어요` 줄도 이 모양을 쓴다. 합의했으면 누르면
/// 계약 화면(결제나 협업)이 열리고 끝에 `›`가 붙는다.
class _EndedLine extends StatelessWidget {
  const _EndedLine({required this.text, required this.onTap});

  final String text;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = CoraTextStyles.bodySmall.copyWith(
      fontWeight: FontWeight.w500,
      color: c.textSecondary,
    );
    final line = Padding(
      padding: const EdgeInsets.fromLTRB(24, 4, 24, 12),
      child: Row(
        spacing: 6,
        children: [
          Flexible(child: Text(text, style: style)),
          if (onTap != null) Text('›', style: style),
        ],
      ),
    );
    return Semantics(
      container: true,
      liveRegion: true,
      button: onTap != null,
      label: text,
      onTap: onTap,
      child: ExcludeSemantics(
        child: onTap == null ? line : CoraPressable(onTap: onTap, child: line),
      ),
    );
  }
}

/// 크리에이터가 수락한 뒤 본문 자리에 놓이는 안내 칸(A6 수락 뒤 칸과 같은 모양).
class _AcceptedPanel extends StatelessWidget {
  const _AcceptedPanel({required this.onConfirm});

  final VoidCallback onConfirm;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Padding(
      padding: EdgeInsets.fromLTRB(12, 0, 12, bottom),
      child: Semantics(
        container: true,
        liveRegion: true,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(CoraRadius.xxl),
          ),
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 10,
                children: [
                  Text(
                    ProposalDetailPage.acceptedTitle,
                    style: CoraTextStyles.title.copyWith(
                      fontSize: 24,
                      letterSpacing: -0.96,
                      height: 1.448,
                      color: c.text,
                    ),
                  ),
                  Text(
                    ProposalDetailPage.acceptedBody,
                    style: CoraTextStyles.body.copyWith(color: c.textSecondary),
                  ),
                  const SizedBox(height: 14),
                  CoraPrimaryButton(
                    label: ProposalDetailPage.confirm,
                    onPressed: onConfirm,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Loaded extends ConsumerWidget {
  const _Loaded({
    required this.state,
    required this.store,
    required this.onAccept,
    required this.onReply,
    required this.onCounter,
    required this.onConnect,
    required this.onEnd,
    required this.onOpenContract,
    required this.onCancelOffer,
    required this.onChat,
  });

  final ProposalDetailState state;
  final bool store;
  final VoidCallback onAccept;
  final VoidCallback onReply;
  final VoidCallback onCounter;
  final VoidCallback onConnect;
  final ValueChanged<String> onEnd;
  final VoidCallback onOpenContract;
  final VoidCallback onCancelOffer;
  final VoidCallback onChat;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final detail = state.detail;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final burden = detail.latest.terms.reward.maxCashBurden;
    final notice = ReviewSendPage.notice(
      version: detail.latest.number,
      maxCashBurden: burden,
      feeRate: detail.feeRate,
      showFee: store,
    );
    // 협업 면책 한 줄(설계 2026-11-25 7.1). 설정을 읽는 동안이나 못 읽었으면 줄 없이 화면을 그대로 쓴다.
    final disclaimer = ref.watch(
      serverConfigViewModelProvider.select(
        (config) => config.value?.collaborationDisclaimer ?? '',
      ),
    );
    // 수락할 차례(끝나지도, 상대를 기다리지도 않음)에만 수락 버튼 묶음 맨 위에 둔다.
    final showDisclaimer =
        disclaimer.isNotEmpty && !detail.ended && !detail.waiting;
    final actions = _actions(context);
    final seen = seenLine(detail);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (detail.ended)
                  _EndedLine(
                    text: endedText(
                      detail.endKind,
                      detail.endReason,
                      endedByMyBlock: detail.endedByMyBlock,
                    ),
                    // 취소하거나 환불돼 닫힌 계약은 열 곳이 없다.
                    onTap:
                        detail.endKind == ProposalEndKind.agreed &&
                            detail.collaborationId != null &&
                            !_contractClosed(state.contractStage)
                        ? onOpenContract
                        : null,
                  ),
                // 상대의 답을 기다리는 제안에서 상대가 최신 판본을 열어 봤다(설계 2026-11-25 6장). 끝난 제안 줄과 같은 자리·모양.
                if (seen != null) _EndedLine(text: seen, onTap: null),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                  child: TermsRecipientCard(
                    label: detail.latest.authorParty == detail.myParty
                        ? ReviewSendPage.recipientLabel
                        : ProposalDetailPage.senderLabel,
                    name: detail.counterpart.name,
                    photoUrl: detail.counterpart.photoUrl,
                  ),
                ),
                // 대화하기는 받는 사람 카드 바로 아래, 스크롤 영역에 둔다. 아래에 붙은 응답 버튼 묶음을 늘리지 않아 작은
                // 화면에서도 수락·끝내기 버튼이 첫 화면에 남는다.
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                  child: CoraSecondaryButton(
                    label: ProposalDetailPage.chatLabel,
                    tone: CoraSecondaryTone.subtle,
                    buttonHeight: 52,
                    onPressed: state.busy ? null : onChat,
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                  child: TermsRowsCard(rows: _rows(detail)),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 10, 24, 0),
                  child: Text(
                    notice,
                    style: CoraTextStyles.legal.copyWith(
                      color: c.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (actions.isNotEmpty || state.notice != null)
          Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 8,
              children: [
                // 수락하기 전에 읽는 자리다. A8과 같이 면책 → 상태 문구 → 버튼 순서라 상태 문구가 그 버튼에 붙어 있다.
                if (showDisclaimer)
                  FinePrintNotice(disclaimer, textAlign: TextAlign.center),
                if (state.notice != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(
                        state.notice!,
                        textAlign: TextAlign.center,
                        style: CoraTextStyles.meta.copyWith(color: c.text),
                      ),
                    ),
                  ),
                ...actions,
              ],
            ),
          ),
      ],
    );
  }

  /// 차례에 따른 버튼. 끝난 제안에는 없다.
  List<Widget> _actions(BuildContext context) {
    final detail = state.detail;
    final busy = state.busy;
    if (detail.ended) {
      // 수락했지만 결제 전인 오퍼는 사장님이 취소할 수 있다(결제한 뒤에는 협업의 취소 요청이 맡는다).
      return store && state.contractStage == CollaborationStage.awaitingPayment
          ? [
              CoraSecondaryButton(
                label: CancelOfferSheet.cancel,
                tone: CoraSecondaryTone.subtle,
                onPressed: busy ? null : onCancelOffer,
              ),
            ]
          : const [];
    }
    if (detail.waiting) {
      return [
        CoraSecondaryButton(
          label: ProposalDetailPage.cancelLabel,
          tone: CoraSecondaryTone.subtle,
          onPressed: busy ? null : () => onEnd(ProposalDetailPage.cancelLabel),
        ),
      ];
    }
    final instagramGate = !store && detail.needsInstagram;
    final endButton = CoraSecondaryButton(
      label: store
          ? ProposalDetailPage.endLabel
          : ProposalDetailPage.declineLabel,
      tone: CoraSecondaryTone.subtle,
      fitLabel: true,
      onPressed: busy
          ? null
          : () => onEnd(
              store
                  ? ProposalDetailPage.endLabel
                  : ProposalDetailPage.declineLabel,
            ),
    );
    return [
      if (instagramGate)
        Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Semantics(
            liveRegion: true,
            child: Text(
              ReviewSendPage.needsInstagram,
              textAlign: TextAlign.center,
              style: CoraTextStyles.meta.copyWith(color: context.colors.text),
            ),
          ),
        ),
      CoraPrimaryButton(
        label: instagramGate
            ? ReviewSendPage.connectInstagram
            : ProposalDetailPage.acceptLabel,
        onPressed: busy ? null : (instagramGate ? onConnect : onAccept),
        look: CoraPrimaryButtonLook.accent,
      ),
      // 빠른 입찰은 새 판본을 받지 않아(설계 B3, 서버도 409) 판본을 내는 단추(크리에이터의 역제안, 광고주의
      // `고쳐서 다시 보내기`)를 두지 않고 끝내기만 남긴다.
      if (detail.isBid)
        endButton
      else
        Row(
          spacing: 8,
          children: [
            Expanded(
              flex: 5,
              child: CoraSecondaryButton(
                label: store
                    ? ProposalDetailPage.replyLabel
                    : ProposalDetailPage.counterLabel,
                tone: CoraSecondaryTone.subtle,
                fitLabel: true,
                onPressed: busy ? null : (store ? onReply : onCounter),
              ),
            ),
            Expanded(flex: 3, child: endButton),
          ],
        ),
    ];
  }

  /// F2와 같은 줄에 크리에이터가 쓴 판본이면 아이디어·표현 원칙·시리즈를 더한다. 앞 판본과 달라진 줄에 표지가 붙는다.
  List<TermsRow> _rows(ProposalDetail detail) {
    final latest = detail.latest;
    final terms = latest.terms;
    final reward = terms.reward;
    bool changed(ProposalField field) => detail.changed.contains(field);
    final previous = detail.previous;
    final burdenChanged =
        previous != null &&
        previous.terms.reward.maxCashBurden != reward.maxCashBurden;
    final byCreator = latest.authorParty == ProposalParty.creator;
    final recruit = (detail.recruitLine ?? '').trim();
    return [
      TermsRow(
        label: ReviewSendPage.recruitLabel,
        value: recruit.isEmpty
            ? detail.storeName
            : '${detail.storeName} · $recruit',
      ),
      TermsRow(
        label: ReviewSendPage.deliverableLabel,
        value: deliverableLine(terms.format, terms.pieces),
        changed: changed(ProposalField.format),
      ),
      TermsRow(
        label: ReviewSendPage.benefitLabel,
        value: reward.voucher == null
            ? ReviewSendPage.none
            : benefitLine(reward.voucher!),
        changed: changed(ProposalField.voucher),
      ),
      TermsRow(
        label: ReviewSendPage.fixedCashLabel,
        value: reward.fixedCash == 0
            ? ReviewSendPage.none
            : fixedCashLabel(reward.fixedCash),
        changed: changed(ProposalField.fixedCash),
      ),
      TermsRow(
        label: viewPayName(terms.countUnit),
        value: reward.viewPay == null
            ? ReviewSendPage.none
            : viewPayLine(reward.viewPay!, terms.countUnit),
        changed: changed(ProposalField.viewPay),
      ),
      TermsRow(
        label: ReviewSendPage.usageRightsLabel,
        value: usageRightsLabel(terms.usageRights),
        changed: changed(ProposalField.usageRights),
      ),
      TermsRow(
        label: ReviewSendPage.deliveryLabel,
        value: deliveryDateLabel(terms.deliveryDueDate),
        changed: changed(ProposalField.deliveryDueDate),
      ),
      if (byCreator) ...[
        TermsRow(
          label: ProposalDetailPage.ideaLabel,
          value: (latest.idea ?? '').trim().isEmpty
              ? ReviewSendPage.none
              : latest.idea!.trim(),
          changed: changed(ProposalField.idea),
        ),
        TermsRow(
          label: ProposalDetailPage.principlesLabel,
          value: principlesLabel(latest.principles),
          changed: changed(ProposalField.principles),
        ),
        TermsRow(
          label: ProposalDetailPage.seriesLabel,
          value: _seriesValue(latest.series),
          changed: changed(ProposalField.series),
        ),
      ],
      TermsRow(
        label: ReviewSendPage.burdenLabel,
        value: wonExact(reward.maxCashBurden),
        bold: true,
        changed: burdenChanged,
      ),
    ];
  }

  /// `한 그릇 일기 · 30초 릴스`. 설명이 없으면 형식 이름을, 시리즈 없이 형식만 골랐으면 `없음`이다.
  static String _seriesValue(OfferVersionSeries? series) {
    final name = (series?.name ?? '').trim();
    if (series == null || name.isEmpty) return ReviewSendPage.none;
    final format = series.format;
    final detail = format == null
        ? (series.note ?? '').trim()
        : seriesSubtitle(series.note, format);
    return detail.isEmpty ? name : '$name · $detail';
  }
}

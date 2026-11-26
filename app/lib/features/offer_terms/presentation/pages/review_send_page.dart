import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/time/clock.dart';
import '../../../../core/time/kst.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_step_header.dart';
import '../../../../core/ui/fine_print_notice.dart';
import '../../../instagram_connect/presentation/viewmodels/instagram_connect_view_model.dart';
import '../../../server_config/domain/server_config.dart';
import '../../../server_config/presentation/viewmodels/server_config_view_model.dart';
import '../../../store_onboarding/presentation/viewmodels/my_store_view_model.dart';
import '../../domain/offer_terms.dart';
import '../../domain/proposal_draft.dart';
import '../../../negotiation/presentation/terms_text.dart'
    show compareUsageLabel;
import '../brand_proposal_copy.dart';
import '../offer_terms_text.dart';
import '../viewmodels/proposal_draft_view_model.dart';
import '../widgets/delivery_date_sheet.dart';
import '../widgets/terms_summary.dart';
import '../widgets/usage_rights_sheet.dart';

/// F2 보내기 전 검토(NReviewSend / DarkNReviewSend). 받는 사람과 조건을 한 번 더 보여 주고, 마지막
/// 버튼이 [onSend]로 고른 조건을 넘긴다. `고치기`는 F1로 돌아가며 고른 값은 그대로다.
///
/// 모집 조건([RecruitTarget])이면 받는 사람이 `공개 모집`이고 버튼이 `이 조건으로 공개하기`다.
/// 크리에이터가 내는 제안([CounterTarget])에는 이용료 문장이 없다(이용료는 가게가 낸다).
/// [onSend]가 예외(`Exception`)를 던지면 이 화면에 머물며 [failureMessage]를 보인다.
class ReviewSendPage extends ConsumerStatefulWidget {
  const ReviewSendPage({
    super.key,
    required this.target,
    required this.onSend,
    this.recipientPhotoUrl,
    this.failureMessage = defaultFailureMessage,
  });

  final ProposalTarget target;
  final Future<void> Function(OfferTerms terms) onSend;

  /// 받는 사람의 사진. 없으면 사진 자리만 보인다.
  final String? recipientPhotoUrl;
  final String failureMessage;

  static const pageLabel = '제안 만들기';
  static const step = 3;
  static const totalSteps = 3;
  static const title = '받는 사람과 조건을\n한 번 더 확인해요.';
  static const recipientLabel = '받는 사람';
  static const openCallRecipient = '공개 모집';
  static const recruitLabel = '모집';
  static const deliverableLabel = '결과물';
  static const benefitLabel = '제공 혜택';
  static const fixedCashLabel = '고정 현금';
  static const viewPayLabel = '조회수 수당';
  static const usageRightsLabel = '사용권';
  static const deliveryLabel = '납품일';
  static const burdenLabel = '최대 현금 부담';
  static const none = '없음';
  static const editLabel = '고치기';
  static const sendLabel = '이 조건으로 보내기';
  static const publishLabel = '이 조건으로 공개하기';
  static const defaultFailureMessage = '잠시 문제가 생겼어요. 다시 시도해 주세요.';
  static const loadFailed = '조건을 불러오지 못했어요.';
  static const needsInstagram = '인스타그램을 연동하면 수락할 수 있어요';
  static const connectInstagram = '연동하기';
  static const openCallNotice = '크리에이터가 가게 페이지에서 이 조건을 봐요. 오퍼를 보낼 때 바꿀 수 있어요.';

  /// 안내. 이용료는 최대 현금 부담이 있을 때만, 그리고 가게가 내는 제안에만 쓴다.
  static String notice({
    required int version,
    required int maxCashBurden,
    required int feeRate,
    required bool showFee,
  }) {
    const head = '보낸다고 합의가 되는 건 아니에요. 상대가 수락하면 그때 결제해요.';
    final fixed = '보낸 조건은 ${versionWithRo(version)} 고정';
    if (!showFee || maxCashBurden == 0) return '$head $fixed돼요.';
    final fee = feeAmountLabel(maxCashBurden, feeRate);
    return '$head $fixed되고, 이용료 $fee은 별도예요.';
  }

  @override
  ConsumerState<ReviewSendPage> createState() => _ReviewSendPageState();
}

class _ReviewSendPageState extends ConsumerState<ReviewSendPage> {
  bool _sending = false;

  /// 보내기에 실패했을 때 보일 문구. 실패하지 않았으면 null이다.
  String? _failedMessage;

  Future<void> _send(OfferTerms terms) async {
    if (_sending) return;
    setState(() {
      _sending = true;
      _failedMessage = null;
    });
    try {
      await widget.onSend(terms);
      // 성공하면 보통 화면이 닫힌다. 그대로 남는 화면이면 다시 누를 수 있게 둔다.
      if (mounted) setState(() => _sending = false);
    } on Exception catch (error) {
      if (mounted) {
        setState(() {
          _sending = false;
          // 보내는 쪽이 실패 이유에 맞는 문구를 줬으면 그것을, 아니면 기본 문구를 보인다.
          _failedMessage = error is ProposalSendFailure && error.message != null
              ? error.message
              : widget.failureMessage;
        });
      }
    }
  }

  Future<void> _pickUsageRights(OfferTerms terms) async {
    final picked = await showUsageRightsSheet(
      context,
      selected: terms.usageRights,
    );
    if (picked == null || !mounted) return;
    ref
        .read(proposalDraftViewModelProvider(widget.target).notifier)
        .setUsageRights(picked);
  }

  /// `납품일` 줄을 눌렀다: 달력 시트에서 날짜를 고르거나 `결제 후 14일 안`으로 되돌린다. 오늘은 한국 날짜로 센다.
  Future<void> _pickDeliveryDate(OfferTerms terms) async {
    final picked = await showDeliveryDateSheet(
      context,
      today: kstDate(ref.read(clockProvider).now()),
      selected: terms.deliveryDueDate,
    );
    if (picked == null || !mounted) return;
    ref
        .read(proposalDraftViewModelProvider(widget.target).notifier)
        .setDeliveryDueDate(picked.date);
  }

  /// 크리에이터가 조회수 수당이 켜진 제안을 보내려는데 인스타그램 연동이 없다. 서버 `needsInstagram`과 같은
  /// 규칙이다: 릴스와 카드뉴스의 조회수 수당만 연동으로 조회수를 읽는다(쇼츠와 블로그는 아니다). 연동을
  /// 읽는 중이거나 읽지 못했으면 막지 않는다(서버가 보낼 때 다시 확인한다).
  bool _needsInstagram(OfferTerms terms) {
    final readsViewsByInstagram =
        terms.format == ContentFormat.reels ||
        terms.format == ContentFormat.cardNews;
    final target = widget.target;
    // 크리에이터가 내는 제안: 역제안(F6)과 서로 관심 뒤에 크리에이터가 먼저 내는 브랜드 계약 판본.
    final byCreator =
        target is CounterTarget ||
        (target is BrandProposalTarget && !target.proposedByBrand);
    if (!byCreator || terms.reward.viewPay == null || !readsViewsByInstagram) {
      return false;
    }
    final connection = ref.watch(instagramConnectViewModelProvider);
    return connection.hasValue && connection.requireValue.connection == null;
  }

  Future<void> _connectInstagram() async {
    await context.push(AppRoutes.creatorInstagram);
    // 연동하고 돌아오면 연동 상태를 다시 읽어 `이 조건으로 보내기`가 돌아오게 한다.
    ref.invalidate(instagramConnectViewModelProvider);
  }

  String? _storeName() {
    final target = widget.target;
    if (target is CounterTarget) return target.storeName;
    // 브랜드의 제안은 가게를 읽지 않는다(브랜드에는 가게가 없다).
    if (target is BrandProposalTarget) return target.recruitLine;
    return ref.watch(myStoreViewModelProvider.select((s) => s.value?.name));
  }

  String _recipientName() => switch (widget.target) {
    RecruitTarget() => ReviewSendPage.openCallRecipient,
    NewOfferTarget(:final creatorName) => creatorName,
    ReplyTarget(:final counterpartName) => counterpartName,
    CounterTarget(:final storeName) => storeName,
    BrandProposalTarget(:final recipientName) => recipientName,
  };

  @override
  Widget build(BuildContext context) {
    final target = widget.target;
    final config = ref.watch(serverConfigViewModelProvider);
    final draft = ref.watch(proposalDraftViewModelProvider(target));
    final storeName = _storeName() ?? '';
    final Widget body;
    if (config.value != null && draft.value != null) {
      body = _Body(
        target: target,
        terms: draft.value!,
        config: config.value!,
        recipientName: _recipientName(),
        recipientPhotoUrl: widget.recipientPhotoUrl,
        storeName: storeName,
        sending: _sending,
        failedMessage: _failedMessage,
        onSend: () => _send(draft.value!),
        onPickUsageRights: () => _pickUsageRights(draft.value!),
        onPickDeliveryDate: () => _pickDeliveryDate(draft.value!),
        onEdit: () => Navigator.of(context).maybePop(),
        needsInstagram: _needsInstagram(draft.value!),
        onConnect: _connectInstagram,
      );
    } else if (config.hasError || draft.hasError) {
      body = CoraStateView.loadFailed(
        title: ReviewSendPage.loadFailed,
        onRetry: () {
          ref.invalidate(serverConfigViewModelProvider);
          ref.invalidate(proposalDraftViewModelProvider(target));
        },
      );
    } else {
      body = const CoraStateView.loading();
    }
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraStepHeader(
              pageLabel: ReviewSendPage.pageLabel,
              step: target is BrandProposalTarget
                  ? BrandProposalCopy.reviewStep
                  : ReviewSendPage.step,
              total: target is BrandProposalTarget
                  ? BrandProposalCopy.totalSteps
                  : ReviewSendPage.totalSteps,
              onBack: _sending ? null : () => Navigator.of(context).maybePop(),
            ),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({
    required this.target,
    required this.terms,
    required this.config,
    required this.recipientName,
    required this.recipientPhotoUrl,
    required this.storeName,
    required this.sending,
    required this.failedMessage,
    required this.onSend,
    required this.onPickUsageRights,
    required this.onPickDeliveryDate,
    required this.onEdit,
    required this.needsInstagram,
    required this.onConnect,
  });

  final ProposalTarget target;
  final OfferTerms terms;
  final ServerConfig config;
  final String recipientName;
  final String? recipientPhotoUrl;
  final String storeName;
  final bool sending;
  final String? failedMessage;
  final VoidCallback onSend;
  final VoidCallback onPickUsageRights;
  final VoidCallback onPickDeliveryDate;
  final VoidCallback onEdit;

  /// 인스타그램 연동이 필요해 보내기 버튼 자리에 `연동하기`가 보인다.
  final bool needsInstagram;
  final VoidCallback onConnect;

  bool get _recruit => target is RecruitTarget;
  BrandProposalTarget? get _brand =>
      target is BrandProposalTarget ? target as BrandProposalTarget : null;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final reward = terms.reward;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final burden = reward.maxCashBurden;
    final brand = _brand;
    final rows = brand != null
        ? <TermsRow>[
            TermsRow(label: ReviewSendPage.recruitLabel, value: storeName),
            TermsRow(
              label: ReviewSendPage.deliverableLabel,
              value: '${formatLabel(terms.format)} ${terms.pieces}편',
            ),
            TermsRow(
              label: BrandProposalCopy.reviewBenefitLabel,
              value: reward.voucher == null
                  ? BrandProposalCopy.benefitOff
                  : BrandProposalCopy.benefitOn,
            ),
            TermsRow(
              label: BrandProposalCopy.reviewFixedCashLabel,
              value: fixedCashLabel(reward.fixedCash),
            ),
            TermsRow(
              label: BrandProposalCopy.reviewViewPayLabel,
              value: reward.viewPay == null
                  ? ReviewSendPage.none
                  : brandViewPayLine(reward.viewPay!),
            ),
            // 사용권은 그 판본의 값이라 고치지 못한다(줄을 눌러도 열리지 않는다).
            TermsRow(
              label: ReviewSendPage.usageRightsLabel,
              value: compareUsageLabel(brand.usageRights),
            ),
            TermsRow(
              label: ReviewSendPage.burdenLabel,
              value: wonExact(burden),
              bold: true,
            ),
          ]
        : <TermsRow>[
            TermsRow(label: ReviewSendPage.recruitLabel, value: storeName),
            TermsRow(
              label: ReviewSendPage.deliverableLabel,
              value: deliverableLine(terms.format, terms.pieces),
            ),
            TermsRow(
              label: ReviewSendPage.benefitLabel,
              value: reward.voucher == null
                  ? ReviewSendPage.none
                  : benefitLine(reward.voucher!),
            ),
            TermsRow(
              label: ReviewSendPage.fixedCashLabel,
              value: reward.fixedCash == 0
                  ? ReviewSendPage.none
                  : fixedCashLabel(reward.fixedCash),
            ),
            TermsRow(
              label: ReviewSendPage.viewPayLabel,
              value: reward.viewPay == null
                  ? ReviewSendPage.none
                  : viewPayLine(reward.viewPay!),
            ),
            TermsRow(
              label: ReviewSendPage.usageRightsLabel,
              value: usageRightsLabel(terms.usageRights),
              onTap: onPickUsageRights,
            ),
            // 판본마다 정하는 값이라 모집 조건(공개 모집)에는 없다.
            if (!_recruit)
              TermsRow(
                label: ReviewSendPage.deliveryLabel,
                value: deliveryDateLabel(terms.deliveryDueDate),
                onTap: onPickDeliveryDate,
              ),
            TermsRow(
              label: ReviewSendPage.burdenLabel,
              value: wonExact(burden),
              bold: true,
            ),
          ];
    final notice = _recruit
        ? ReviewSendPage.openCallNotice
        : ReviewSendPage.notice(
            version: target.versionNumber,
            maxCashBurden: burden,
            feeRate: brand != null
                ? config.feeRates.brandContract
                : config.feeRates.storeOffer,
            // 이용료는 맡기는 쪽이 낸다: 크리에이터가 내는 제안에는 이용료 문장이 없다.
            showFee: brand != null
                ? brand.proposedByBrand
                : target is! CounterTarget,
          );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 20, 24, 0),
                  child: Semantics(
                    header: true,
                    child: Text(
                      ReviewSendPage.title,
                      style: CoraTextStyles.title.copyWith(color: c.text),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                  child: TermsRecipientCard(
                    label: ReviewSendPage.recipientLabel,
                    name: recipientName,
                    photoUrl: recipientPhotoUrl,
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                  child: TermsRowsCard(rows: rows),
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
                // 협업 면책 한 줄(설계 2026-11-25 7.1). 서버 문구를 그대로 쓰고, 비어 있으면 줄이 없다.
                // 문구가 가게 협업(가게와 크리에이터, 방문·체험) 이야기라 브랜드 제안에는 두지 않는다.
                if (brand == null && config.collaborationDisclaimer.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 8, 24, 0),
                    child: FinePrintNotice(config.collaborationDisclaimer),
                  ),
              ],
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (needsInstagram)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      ReviewSendPage.needsInstagram,
                      textAlign: TextAlign.center,
                      style: CoraTextStyles.meta.copyWith(color: c.text),
                    ),
                  ),
                ),
              if (failedMessage != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      failedMessage!,
                      textAlign: TextAlign.center,
                      style: CoraTextStyles.meta.copyWith(color: c.text),
                    ),
                  ),
                ),
              Row(
                spacing: 8,
                children: [
                  Expanded(
                    flex: 5,
                    child: CoraSecondaryButton(
                      label: ReviewSendPage.editLabel,
                      onPressed: sending ? null : onEdit,
                      tone: CoraSecondaryTone.subtle,
                    ),
                  ),
                  Expanded(
                    flex: 8,
                    child: CoraPrimaryButton(
                      label: needsInstagram
                          ? ReviewSendPage.connectInstagram
                          : (_recruit
                                ? ReviewSendPage.publishLabel
                                : ReviewSendPage.sendLabel),
                      onPressed: sending
                          ? null
                          : (needsInstagram ? onConnect : onSend),
                      look: CoraPrimaryButtonLook.accent,
                      fitLabel: true,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

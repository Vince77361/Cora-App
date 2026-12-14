import 'dart:math' as math;

import 'package:flutter/material.dart' hide StepState;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/app_config_provider.dart';
import '../../../../core/count_unit.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/text/count_and_date_labels.dart' show countLabel;
import '../../../../core/text/josa.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../offer_terms/presentation/offer_terms_text.dart';
import '../../../retrospective/presentation/retro_text.dart';
import '../../../server_config/presentation/viewmodels/server_config_view_model.dart';
import '../../../view_report/presentation/widgets/view_report_entry_row.dart';
import '../../domain/collaboration.dart';
import '../collaboration_text.dart';
import '../link_launcher.dart';
import '../../../../core/browser/mail_launcher.dart';
import '../store_collaboration_text.dart';
import '../viewmodels/collaboration_view_model.dart';
import '../widgets/cancel_collaboration_sheet.dart';
import '../widgets/collaboration_parts.dart';
import '../widgets/delivery_box.dart';
import '../widgets/delivery_dispute_sheet.dart';

/// 사장님의 협업 진행 화면. 설계가 "A7과 같은 구성"이라 캔버스 NEscrow / DarkNEscrow의 모양
/// (머리, 보관 상자, 단계 목록, 아래 버튼)을 그대로 쓰고 문구만 사장님 쪽 말이다. 캔버스에는 이 화면이
/// 따로 없다.
class StoreCollaborationPage extends ConsumerStatefulWidget {
  const StoreCollaborationPage({super.key, required this.collaborationId});

  final String collaborationId;

  static const held = '보관 중인 금액';
  static const viewsLabel = '현재 조회수';
  static const clicksLabel = '현재 클릭 수';
  static const refundLabel = '예상 환급액';
  static const submitFirst = '크리에이터가 링크를 제출하면 집계가 시작돼요.';
  static const viewContent = '올라온 콘텐츠 보기';

  /// 끝난 협업의 G1 입구(캔버스에 없다).
  static const seeResult = '7일 결과 보기';
  static const inquiry = '문의하기';

  /// `…` 메뉴와 확인 시트.
  static const requestMenu = '협업 취소 요청';
  static const requestConfirmTitle = '크리에이터가 동의하면 취소되고 결제 금액을 모두 돌려받아요.';
  static const requestConfirm = '요청하기';
  static const requestKeep = '그대로 두기';
  static const requested = '취소 요청을 보냈어요. 3일 안에 답이 없으면 요청이 사라져요.';

  /// 캔버스에 없는 상태의 문구.
  static const settledDone = '정산이 끝났어요.';
  static const finalViewsLabel = '최종 조회수';
  static const finalClicksLabel = '최종 클릭 수';

  /// 블로그 클릭 수당: 제출한 글 안에서 추적 링크를 찾지 못했다(서버가 false를 줄 때만).
  static const trackingLinkMissing = '글에서 추적 링크를 찾지 못했어요';
  static const ended = '끝난 협업이에요';
  static const voucherHeld = '제공한 식사권';
  static const waitingPayment = '결제를 기다리고 있어요';
  static const noRefundYet = '-';

  static String title(String name) =>
      '$name${josaOf(name, JosaPair.gwaWa)}의 협업';
  static String settledSummary(int payout, int refund) =>
      '지급 ${wonExact(payout)} · 환급 ${wonExact(refund)}';

  @override
  ConsumerState<StoreCollaborationPage> createState() =>
      _StoreCollaborationPageState();
}

class _StoreCollaborationPageState
    extends ConsumerState<StoreCollaborationPage> {
  CollaborationViewModel get _vm =>
      ref.read(collaborationViewModelProvider(widget.collaborationId).notifier);

  void _leave() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.store);
    }
  }

  Future<void> _inquire(Collaboration c) async {
    final email = ref.read(appConfigProvider).operatorEmail.trim();
    final opened = await ref
        .read(mailLauncherProvider)
        .compose(
          to: email.isEmpty ? null : email,
          subject: inquirySubject(c.id),
        );
    if (!mounted || opened) return;
    showCoraToast(context, mailFailedMessage);
  }

  /// 크리에이터가 낸 링크는 `http`·`https`일 때만 바깥 브라우저로 연다.
  Future<void> _viewContent(Collaboration c) async {
    final url = openableLink(c.submittedUrl);
    final opened =
        url != null && await ref.read(externalLinkLauncherProvider).open(url);
    if (!mounted || opened) return;
    showCoraToast(context, linkFailedMessage);
  }

  /// `문제가 있어요` 시트. 이미 결정돼(409) 최신 상태로 바뀌었으면 시트는 닫히고 안내줄이 이유를 말한다. 그 밖의
  /// 실패는 쓴 글을 잃지 않게 시트 안에 문구를 보인다.
  Future<void> _openDisputeSheet() => showDeliveryDisputeSheet(
    context,
    onSubmit: (reason, note) async {
      final result = await _vm.disputeDelivery(reason, note);
      return result.outcome == DeliveryOutcome.failed
          ? (result.message ?? actionFailedMessage)
          : null;
    },
  );

  void _openResult(Collaboration c) =>
      context.push(AppRoutes.storeResult(c.id));

  /// 회고(15)를 연다. 돌아오면 `회고 고치기`로 바뀌었을 수 있어 협업을 다시 읽는다.
  Future<void> _openRetrospective() async {
    await context.push<void>(
      AppRoutes.collaborationRetrospective(widget.collaborationId),
    );
    if (mounted) {
      ref.invalidate(collaborationViewModelProvider(widget.collaborationId));
    }
  }

  @override
  Widget build(BuildContext context) {
    // 실패 문구(서버 문구·일반 문구)는 화면에 남기지 않고 토스트로 띄운다. 뷰모델이 동작을 시작할 때 notice를 비우므로
    // 같은 문구가 두 번째로 나도 null → 문구로 바뀌어 매번 뜬다.
    ref.listen(collaborationViewModelProvider(widget.collaborationId), (
      prev,
      next,
    ) {
      final notice = next.value?.notice;
      if (notice != null && notice != prev?.value?.notice) {
        showCoraToast(context, notice);
      }
    });
    final async = ref.watch(
      collaborationViewModelProvider(widget.collaborationId),
    );
    final value = async.value;
    // 서버가 납품 확인을 껐으면 확인 상자를 그리지 않는다. 설정을 읽기 전·못 읽었을 때는 켜진 것으로 본다:
    // 확인 행이 있는 협업이면 서버가 이미 사장님 확인을 기다리고 있다.
    final deliveryEnabled =
        ref
            .watch(serverConfigViewModelProvider)
            .value
            ?.deliveryConfirmationEnabled ??
        true;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(
              title: value == null
                  ? null
                  : StoreCollaborationPage.title(
                      value.collaboration.counterpartName,
                    ),
              onBack: _leave,
              trailing: value != null && value.collaboration.canRequestCancel
                  ? CollaborationMoreButton(
                      onTap: () => showCancelCollaborationSheet(
                        context,
                        onConfirm: _vm.requestCancel,
                        menu: StoreCollaborationPage.requestMenu,
                        confirmTitle:
                            StoreCollaborationPage.requestConfirmTitle,
                        confirm: StoreCollaborationPage.requestConfirm,
                        keep: StoreCollaborationPage.requestKeep,
                      ),
                    )
                  : null,
            ),
            Expanded(
              child: switch (async) {
                AsyncData(:final value) => SingleChildScrollView(
                  padding: const EdgeInsets.only(bottom: 24),
                  child: _Content(
                    collaboration: value.collaboration,
                    busy: value.busy,
                    showDeliveryBox: deliveryEnabled,
                    onConfirmDelivery: _vm.confirmDelivery,
                    onDisputeDelivery: _openDisputeSheet,
                    onViewContent: () => _viewContent(value.collaboration),
                    onSeeResult: () => _openResult(value.collaboration),
                    onOpenReport: () => context.push(
                      AppRoutes.storeViewReport(widget.collaborationId),
                    ),
                    onOpenRetrospective: _openRetrospective,
                  ),
                ),
                AsyncError() => CoraStateView.loadFailed(
                  title: loadFailedMessage,
                  onRetry: () => ref.invalidate(
                    collaborationViewModelProvider(widget.collaborationId),
                  ),
                ),
                _ => const CoraStateView.loading(),
              },
            ),
            if (value != null)
              Padding(
                padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    CoraSecondaryButton(
                      label: StoreCollaborationPage.inquiry,
                      onPressed: () => _inquire(value.collaboration),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _Content extends StatelessWidget {
  const _Content({
    required this.collaboration,
    required this.busy,
    required this.showDeliveryBox,
    required this.onConfirmDelivery,
    required this.onDisputeDelivery,
    required this.onViewContent,
    required this.onSeeResult,
    required this.onOpenReport,
    required this.onOpenRetrospective,
  });

  final Collaboration collaboration;
  final bool busy;
  final bool showDeliveryBox;
  final VoidCallback onConfirmDelivery;
  final VoidCallback onDisputeDelivery;
  final VoidCallback onViewContent;
  final VoidCallback onSeeResult;
  final VoidCallback onOpenReport;
  final VoidCallback onOpenRetrospective;

  /// 7일 결과(G1)가 있는 협업이다: 정산이 끝났고, 식사권만 있던 협업이 아니며(서버는 404), 게시 링크가 있다.
  bool get _hasResult =>
      collaboration.stage == CollaborationStage.settled &&
      (collaboration.hasPerView ||
          collaboration.offerTerms.reward.fixedCash > 0) &&
      (collaboration.submittedUrl ?? '').isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final request = collaboration.cancelRequest;
    final reportStatus = collaboration.viewReportStatus;
    final url = collaboration.submittedUrl ?? '';
    final delivery = collaboration.delivery;
    // 확인 상자는 링크 줄을 품고 있어 같은 링크로 가는 단추를 따로 두지 않는다. 서버는 집계 중(COUNTING)에서만
    // 확인·이의를 받는다(409): 신고·운영 멈춤으로 확인 행이 PENDING인 채 멈춘 협업에는 상자 대신 링크 단추를 둔다.
    final deliveryBox =
        showDeliveryBox &&
        collaboration.stage == CollaborationStage.counting &&
        collaboration.awaitsDeliveryConfirmation &&
        delivery != null &&
        url.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (request != null && request.requestedByMe)
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 4, 16, 0),
            child: _RequestedBanner(),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: _HeldBox(collaboration: collaboration),
        ),
        // 서버가 제출한 글에서 추적 링크를 찾지 못했다고 알릴 때만 보인다(찾았거나 아직 모르면 줄이 없다).
        if (collaboration.trackingLinkFound == false)
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 10, 24, 0),
            child: Semantics(
              liveRegion: true,
              child: Text(
                StoreCollaborationPage.trackingLinkMissing,
                style: CoraTextStyles.bodySmall.copyWith(
                  color: context.colors.textSecondary,
                ),
              ),
            ),
          ),
        // 사장님이 해야 할 일이라 단계 목록 위, 첫 화면에 둔다(아래에 두면 휴대폰에서 스크롤해야 단추가 보인다).
        // 단계 막대는 다섯 칸 그대로다.
        if (deliveryBox)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
            child: DeliveryBox(
              url: url,
              confirmDueAt: delivery.confirmDueAt,
              busy: busy,
              onOpenLink: onViewContent,
              onDispute: onDisputeDelivery,
              onConfirm: onConfirmDelivery,
            ),
          ),
        // A7과 같은 구성이라 두 칸 아래에 같은 성과 확인 줄이 있다.
        if (reportStatus != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
            child: ViewReportEntryRow(
              status: reportStatus,
              onTap: onOpenReport,
              unit: collaboration.countUnit,
            ),
          ),
        Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            reportStatus == null ? 22 : 16,
            20,
            0,
          ),
          child: CollaborationSteps(
            steps: collaboration.steps,
            titleOf: storeStepTitle,
            subtitleOf: (key) => storeStepSubtitle(collaboration, key),
          ),
        ),
        if (!deliveryBox && url.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: CoraSecondaryButton(
              label: StoreCollaborationPage.viewContent,
              onPressed: onViewContent,
            ),
          ),
        if (_hasResult)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: CoraSecondaryButton(
              label: StoreCollaborationPage.seeResult,
              onPressed: onSeeResult,
            ),
          ),
        // 정산이 끝난 뒤 나만 보는 회고를 남긴다(15). 이미 남겼으면 고친다.
        if (collaboration.canWriteRetrospective)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: CoraSecondaryButton(
              label: RetroTexts.openLabel(
                hasMine: collaboration.hasMyRetrospective,
              ),
              onPressed: onOpenRetrospective,
            ),
          ),
      ],
    );
  }
}

/// 취소 요청을 보낸 뒤의 띠(캔버스에 없다): 크리에이터 쪽 취소 요청 띠와 같은 `surface` 칸에 문구만.
class _RequestedBanner extends StatelessWidget {
  const _RequestedBanner();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.xl),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
        child: Semantics(
          liveRegion: true,
          child: Text(
            StoreCollaborationPage.requested,
            style: CoraTextStyles.bodySmall.copyWith(color: c.text),
          ),
        ),
      ),
    );
  }
}

/// 보관 상자. 모양은 [CollaborationBox](A7의 `section`)와 같고, 단계에 맞는 사장님 쪽 문구를 고른다.
class _HeldBox extends StatelessWidget {
  const _HeldBox({required this.collaboration});

  final Collaboration collaboration;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final co = collaboration;
    switch (co.stage) {
      case CollaborationStage.settled:
        final s = co.settlement;
        final views = s?.finalViews;
        return CollaborationBox(
          label: StoreCollaborationPage.settledDone,
          big: s == null
              ? null
              : StoreCollaborationPage.settledSummary(
                  s.payoutAmount,
                  s.refundAmount,
                ),
          bigSize: 24,
          lower: views == null
              ? null
              : CollaborationBox.divided(
                  context,
                  Row(
                    children: [
                      Expanded(
                        child: CollaborationStat(
                          label: co.countUnit == CountUnit.click
                              ? StoreCollaborationPage.finalClicksLabel
                              : StoreCollaborationPage.finalViewsLabel,
                          value: countLabel(views, co.countUnit),
                        ),
                      ),
                      const Expanded(child: SizedBox.shrink()),
                    ],
                  ),
                ),
        );
      case CollaborationStage.refunded:
      case CollaborationStage.cancelled:
      case CollaborationStage.contracted:
      case CollaborationStage.guided:
      case CollaborationStage.reviewing:
      case CollaborationStage.approved:
      case CollaborationStage.published:
      case CollaborationStage.other:
        return const CollaborationBox(label: StoreCollaborationPage.ended);
      case CollaborationStage.awaitingPayment:
        // 결제 전에는 보관 중인 돈이 없다. 금액을 보관 중이라고 말하지 않는다.
        return const CollaborationBox(
          label: StoreCollaborationPage.waitingPayment,
        );
      case CollaborationStage.funded:
      case CollaborationStage.counting:
      case CollaborationStage.halted:
        final voucher = co.offerTerms.reward.voucher;
        if (!co.hasEscrow) {
          // 식사권만 있는 협업: 맡긴 돈이 없다.
          return CollaborationBox(
            label: StoreCollaborationPage.voucherHeld,
            big: voucher?.name,
          );
        }
        return CollaborationBox(
          label: StoreCollaborationPage.held,
          big: wonExact(co.escrowAmount),
          note: voucher == null ? null : heldVoucherNote(voucher),
          lower: _lower(context, c),
        );
    }
  }

  Widget? _lower(BuildContext context, CoraColors c) {
    final co = collaboration;
    if (!co.hasEscrow || !hasPerViewReward(co)) return null;
    final views = co.currentViews;
    if (views != null) {
      return CollaborationBox.divided(
        context,
        Row(
          spacing: 8,
          children: [
            Expanded(
              child: CollaborationStat(
                label: co.countUnit == CountUnit.click
                    ? StoreCollaborationPage.clicksLabel
                    : StoreCollaborationPage.viewsLabel,
                value: countLabel(views, co.countUnit),
              ),
            ),
            Expanded(
              child: CollaborationStat(
                label: StoreCollaborationPage.refundLabel,
                value: co.expectedRefund == null
                    ? StoreCollaborationPage.noRefundYet
                    : wonExact(co.expectedRefund!),
              ),
            ),
          ],
        ),
      );
    }
    if (co.stage == CollaborationStage.funded) {
      return CollaborationBox.divided(
        context,
        Text(
          StoreCollaborationPage.submitFirst,
          style: CoraTextStyles.bodySmall.copyWith(color: c.textSecondary),
        ),
      );
    }
    return null;
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_retro_tokens.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/time/clock.dart';
import '../../../../core/time/kst.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/interest_icons.dart'
    show ClosePainter, InterestIcon;
import '../../../keep/presentation/keep_text.dart';
import '../../../keep/presentation/proposal_launcher.dart';
import '../../../keep/presentation/widgets/keep_toast.dart';
import '../../../keep/presentation/widgets/value_sheets.dart';
import '../../../negotiation/presentation/widgets/canvas_text.dart';
import '../../../offer_terms/presentation/offer_terms_text.dart' show won;
import '../../domain/retro_chip.dart';
import '../../domain/retrospective.dart';
import '../retro_text.dart';
import '../viewmodels/retrospective_view_model.dart';

/// 15 회고(Retro / DarkRetro): 나만 보는 기록이다. 위에 상대 이름과 사진, 고른 `잘 맞았던 점`의 수, 두 묶음의 항목,
/// `다음에 가능한 날`과 `다음 희망 제작비`가 있고, 아래 두 버튼이 각각 저장한다. `이번만 할래요`는 저장하고 닫으며,
/// `새 제안 만들기`는 저장하고 받는 사람이 채워진 제안 화면을 연다. 같은 화면이 `회고 고치기`다.
class RetrospectivePage extends ConsumerStatefulWidget {
  const RetrospectivePage({super.key, required this.collaborationId});

  final String collaborationId;

  @override
  ConsumerState<RetrospectivePage> createState() => _RetrospectivePageState();
}

class _RetrospectivePageState extends ConsumerState<RetrospectivePage> {
  RetrospectiveViewModel get _vm =>
      ref.read(retrospectiveViewModelProvider(widget.collaborationId).notifier);

  void _leave() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.keep);
    }
  }

  DateTime get _today {
    final kst = toKst(ref.read(clockProvider).now());
    return DateTime(kst.year, kst.month, kst.day);
  }

  Future<void> _pickDate(RetrospectiveState s) async {
    final picked = await showAvailableDateSheet(
      context,
      today: _today,
      initial: s.availableFrom,
      title: RetroTexts.dateSheetTitle,
    );
    if (picked != null && mounted) _vm.setAvailableFrom(picked.date);
  }

  Future<void> _pickFee(RetrospectiveState s) async {
    final picked = await showHopeFeeSheet(
      context,
      title: RetroTexts.feeSheetTitle,
      initial: s.hopeFee,
    );
    if (picked != null && mounted) _vm.setHopeFee(picked.fee);
  }

  Future<void> _justThisOnce() async {
    final saved = await _vm.justThisOnce();
    if (!saved || !mounted) return;
    showKeepToast(context, RetroTexts.saved);
    _leave();
  }

  /// 저장한 뒤 서버가 알려 준 곳을 연다. 회고의 값은 어느 화면에도 넘기지 않는다.
  Future<void> _newProposal(RetrospectiveState s) async {
    final saved = await _vm.makeNewProposal();
    if (saved == null || !mounted) return;
    final target = saved.newProposal;
    if (target == null) {
      showKeepToast(context, RetroTexts.cannotProposeNow);
      context.go(AppRoutes.keep);
      return;
    }
    final collaboration = s.collaboration;
    final launcher = ref.read(proposalLauncherProvider);
    switch (target.screen) {
      case NewProposalScreen.keep:
        showKeepToast(context, RetroTexts.keepLikeHint);
        context.go(AppRoutes.keep);
        return;
      case NewProposalScreen.f1:
        if (collaboration.isStoreOffer) {
          await launcher.openOffer(
            context,
            creatorId: target.recipientId,
            creatorName: collaboration.counterpartName,
            photoUrl: collaboration.counterpartPhotoUrl,
          );
        } else {
          await launcher.openBrandProposal(
            context,
            creatorId: target.recipientId,
            creatorName: collaboration.counterpartName,
            photoUrl: collaboration.counterpartPhotoUrl,
          );
        }
      case NewProposalScreen.f6:
        await launcher.openStoreProposal(context, storeId: target.recipientId);
    }
    // 제안 화면을 닫고 돌아왔다. 회고는 이미 저장했으므로 회고도 닫는다.
    if (mounted) _leave();
  }

  @override
  Widget build(BuildContext context) {
    final provider = retrospectiveViewModelProvider(widget.collaborationId);
    final async = ref.watch(provider);
    final state = async.value;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Header(onClose: _leave),
            Expanded(
              child: state != null
                  ? _Content(
                      state: state,
                      onToggleGood: _vm.toggleGood,
                      onToggleChange: _vm.toggleChange,
                      onPickDate: () => _pickDate(state),
                      onPickFee: () => _pickFee(state),
                      onJustThisOnce: _justThisOnce,
                      onNewProposal: () => _newProposal(state),
                    )
                  : async.hasError
                  ? CoraStateView.loadFailed(
                      title: RetroTexts.loadFailed,
                      onRetry: () => ref.invalidate(provider),
                    )
                  : const CoraStateView.loading(),
            ),
          ],
        ),
      ),
    );
  }
}

/// 머리: 높이 56, 좌우 `8 / 16`. 왼쪽 닫기(44), 오른쪽 `상대에게 보이지 않는 회고`(12, 보조색).
class _Header extends StatelessWidget {
  const _Header({required this.onClose});

  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      height: 56,
      child: Padding(
        padding: const EdgeInsets.only(left: 8, right: 16),
        child: Row(
          children: [
            Semantics(
              container: true,
              button: true,
              label: RetroTexts.close,
              onTap: onClose,
              child: ExcludeSemantics(
                child: CoraPressable(
                  onTap: onClose,
                  child: SizedBox.square(
                    dimension: 44,
                    child: Center(
                      child: InterestIcon(ClosePainter(c.text), size: 20),
                    ),
                  ),
                ),
              ),
            ),
            // Spacer와 Flexible은 남은 폭을 반씩 나눠 글자가 크면 안내가 `…`로 잘렸다. 안내가 남은 폭을 다 쓰게 한다.
            Expanded(
              child: Text(
                RetroTexts.privateNote,
                textAlign: TextAlign.end,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: canvasText(12, FontWeight.w400, c.textSecondary),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 이름과 `게시 완료`(캔버스: 한 줄, 글자 기준선 맞춤). 글자가 커지면(1.15배 넘게) 긴 이름이 낱글자로 꺾이므로
/// `게시 완료`를 이름 아래로 내려 이름이 폭을 다 쓰게 한다. 색·크기·간격은 그대로다.
class _NameLine extends StatelessWidget {
  const _NameLine({required this.name});

  final String name;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final nameText = Semantics(
      header: true,
      child: Text(
        name,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: canvasText(
          24,
          FontWeight.w900,
          c.text,
          spacingEm: -0.04,
          height: 1.3,
        ),
      ),
    );
    final published = Text(
      RetroTexts.published,
      style: canvasText(12, FontWeight.w400, c.textSecondary),
    );
    if (MediaQuery.textScalerOf(context).scale(1) > 1.15) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 4,
        children: [nameText, published],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      spacing: 8,
      children: [
        Expanded(child: nameText),
        published,
      ],
    );
  }
}

class _Content extends StatelessWidget {
  const _Content({
    required this.state,
    required this.onToggleGood,
    required this.onToggleChange,
    required this.onPickDate,
    required this.onPickFee,
    required this.onJustThisOnce,
    required this.onNewProposal,
  });

  final RetrospectiveState state;
  final ValueChanged<RetroChip> onToggleGood;
  final ValueChanged<RetroChip> onToggleChange;
  final VoidCallback onPickDate;
  final VoidCallback onPickFee;
  final VoidCallback onJustThisOnce;
  final VoidCallback onNewProposal;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final co = state.collaboration;
    final chips = state.chips;
    String label(RetroChip chip) =>
        retroChipLabel(chip, storeOwner: state.storeOwner);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.background,
                borderRadius: BorderRadius.circular(CoraRadius.xxl),
                boxShadow: CoraShadows.floating,
              ),
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _NameLine(name: co.counterpartName),
                    const SizedBox(height: 10),
                    ExcludeSemantics(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: c.text,
                          borderRadius: BorderRadius.circular(2),
                        ),
                        child: const SizedBox(height: 3),
                      ),
                    ),
                    const SizedBox(height: 14),
                    _Cover(
                      photoUrl: co.counterpartPhotoUrl,
                      goodCount: state.good.length,
                    ),
                    const SizedBox(height: 16),
                    _ChipGroup(
                      heading: RetroTexts.goodHeading,
                      chips: chips.good,
                      selected: state.good,
                      labelOf: label,
                      onToggle: onToggleGood,
                    ),
                    const SizedBox(height: 16),
                    _ChipGroup(
                      heading: RetroTexts.changeHeading,
                      chips: chips.change,
                      selected: state.change,
                      labelOf: label,
                      onToggle: onToggleChange,
                    ),
                    const SizedBox(height: 16),
                    IntrinsicHeight(
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        spacing: 8,
                        children: [
                          Expanded(
                            child: _ValueCard(
                              label: RetroTexts.availableLabel,
                              value: state.availableFrom == null
                                  ? RetroTexts.noValue
                                  : RetroTexts.fromDate(state.availableFrom!),
                              onTap: state.busy ? null : onPickDate,
                            ),
                          ),
                          Expanded(
                            child: _ValueCard(
                              label: RetroTexts.feeLabel,
                              value: state.hopeFee == null
                                  ? RetroTexts.noValue
                                  : won(state.hopeFee!),
                              onTap: state.busy ? null : onPickFee,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        _BottomBar(
          question: wantAgainQuestion(state.counterpart),
          notice: state.notice,
          busy: state.busy,
          onJustThisOnce: onJustThisOnce,
          onNewProposal: onNewProposal,
        ),
      ],
    );
  }
}

/// 상대 사진(높이 170, 모서리 20)과 오른쪽 아래의 `잘 맞은 점` 동그라미(92, 라임 92%).
class _Cover extends StatelessWidget {
  const _Cover({required this.photoUrl, required this.goodCount});

  final String? photoUrl;
  final int goodCount;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      height: 170,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: Stack(
          fit: StackFit.expand,
          children: [
            CoraNetworkPhoto(
              url: photoUrl,
              background: CoraRetroTokens.coverFallback,
              alignment: const Alignment(0.24, -0.1),
            ),
            Positioned(
              right: 12,
              bottom: 12,
              child: Semantics(
                container: true,
                label:
                    '${RetroTexts.goodBadge} ${RetroTexts.goodCount(goodCount)}',
                child: ExcludeSemantics(
                  child: DecoratedBox(
                    decoration: const BoxDecoration(
                      color: CoraRetroTokens.goodBadge,
                      shape: BoxShape.circle,
                    ),
                    child: SizedBox.square(
                      dimension: 92,
                      child: Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              RetroTexts.goodCount(goodCount),
                              style: canvasText(
                                24,
                                FontWeight.w900,
                                c.onSoftAction,
                                spacingEm: -0.04,
                                height: 1,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              RetroTexts.goodBadge,
                              style: canvasText(
                                11,
                                FontWeight.w500,
                                c.onSoftAction,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 소제목(13 / 500, 보조색)과 알약 항목들(높이 38, 좌우 14, 사이 6). 고른 항목은 `notifyTabSelected`, 나머지는 `surface`.
class _ChipGroup extends StatelessWidget {
  const _ChipGroup({
    required this.heading,
    required this.chips,
    required this.selected,
    required this.labelOf,
    required this.onToggle,
  });

  final String heading;
  final List<RetroChip> chips;
  final Set<RetroChip> selected;
  final String Function(RetroChip) labelOf;
  final ValueChanged<RetroChip> onToggle;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          header: true,
          child: Text(
            heading,
            style: canvasText(13, FontWeight.w500, c.textSecondary),
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final chip in chips)
              _Chip(
                label: labelOf(chip),
                selected: selected.contains(chip),
                onTap: () => onToggle(chip),
              ),
          ],
        ),
      ],
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: selected ? c.notifyTabSelected : c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.pill),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 38),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Center(
                  widthFactor: 1,
                  child: Text(
                    label,
                    style: canvasText(14, FontWeight.w500, c.text),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// `다음에 가능한 날`·`다음 희망 제작비` 칸(안쪽 12 / 14, 모서리 16, `surface`). 누르면 값을 고른다.
class _ValueCard extends StatelessWidget {
  const _ValueCard({
    required this.label,
    required this.value,
    required this.onTap,
  });

  final String label;
  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      label: '$label $value',
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.md),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: canvasText(12, FontWeight.w400, c.textSecondary),
                  ),
                  const SizedBox(height: 2),
                  Text(value, style: canvasText(16, FontWeight.w500, c.text)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 아래(캔버스 `bottom: 0; padding: 0 16px 20px`): 질문(15 / 500), 버튼 둘(높이 56, 사이 10), 안내(12, 보조색).
class _BottomBar extends StatelessWidget {
  const _BottomBar({
    required this.question,
    required this.notice,
    required this.busy,
    required this.onJustThisOnce,
    required this.onNewProposal,
  });

  final String question;
  final String? notice;
  final bool busy;
  final VoidCallback onJustThisOnce;
  final VoidCallback onNewProposal;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (notice != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  notice!,
                  textAlign: TextAlign.center,
                  style: canvasText(12, FontWeight.w500, c.text),
                ),
              ),
            ),
          Text(
            question,
            textAlign: TextAlign.center,
            style: canvasText(15, FontWeight.w500, c.text),
          ),
          const SizedBox(height: 12),
          Row(
            spacing: 10,
            children: [
              Expanded(
                child: _RetroButton(
                  label: RetroTexts.justThisOnce,
                  background: c.subtleAction,
                  foreground: c.onSubtleAction,
                  weight: FontWeight.w500,
                  onTap: busy ? null : onJustThisOnce,
                ),
              ),
              Expanded(
                child: _RetroButton(
                  label: RetroTexts.newProposal,
                  background: c.accent,
                  foreground: c.onAccent,
                  weight: FontWeight.w700,
                  onTap: busy ? null : onNewProposal,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            RetroTexts.footnote,
            textAlign: TextAlign.center,
            style: canvasText(12, FontWeight.w400, c.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _RetroButton extends StatelessWidget {
  const _RetroButton({
    required this.label,
    required this.background,
    required this.foreground,
    required this.weight,
    required this.onTap,
  });

  final String label;
  final Color background;
  final Color foreground;
  final FontWeight weight;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: Opacity(
            opacity: onTap == null ? 0.6 : 1,
            child: SizedBox(
              height: 56,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: background,
                  borderRadius: BorderRadius.circular(CoraRadius.pill),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Center(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        label,
                        maxLines: 1,
                        style: canvasText(16, weight, foreground),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

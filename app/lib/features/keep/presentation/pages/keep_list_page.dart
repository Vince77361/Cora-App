import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_retro_tokens.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../negotiation/presentation/widgets/canvas_text.dart';
import '../../domain/keep_entry.dart';
import '../keep_text.dart';
import '../proposal_launcher.dart';
import '../viewmodels/keep_list_view_model.dart';
import '../widgets/keep_toast.dart';
import 'keep_entry_edit_sheet.dart';

/// D5 보관함(NKeepList / DarkNKeepList). 머리 `보관함`, 제목 `다시 만나고 싶은 …`, 탭 셋, 줄 목록이다. 줄은 사진, 이름,
/// 상태, `가능한 날`, `희망 제작비`와 버튼이다. 줄을 누르면 편집 시트가 열린다. 스와이프로 저장한 후보를 모은 저장함과는
/// 다른 곳이다.
class KeepListPage extends ConsumerStatefulWidget {
  const KeepListPage({super.key});

  @override
  ConsumerState<KeepListPage> createState() => _KeepListPageState();
}

class _KeepListPageState extends ConsumerState<KeepListPage> {
  KeepTab _tab = KeepTab.all;

  /// 제안 화면이 열려 있는 동안. 닫기 전에 다시 누르면 같은 화면이 한 번 더 쌓이므로 막는다.
  bool _proposalOpen = false;

  KeepListViewModel _vm(KeepTab tab) =>
      ref.read(keepListViewModelProvider(tab).notifier);

  void _leave() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.splash);
    }
  }

  Future<void> _edit(KeepEntry entry) async {
    await showKeepEntryEditSheet(context, entry);
  }

  /// 인사 글을 만들어 그 대화방을 연다. 글은 입력란에만 들어가고 보내지지 않는다.
  Future<void> _greet(KeepEntry entry) async {
    final result = await _vm(_tab).makeGreeting(entry);
    if (!mounted) return;
    if (!result.ok) {
      showKeepToast(context, result.failure!);
      return;
    }
    await context.push<void>(
      AppRoutes.chat(result.conversationId!),
      extra: result.text,
    );
  }

  Future<void> _nextStep(KeepEntry entry) async {
    final action = entry.nextAction;
    if (action == null) return;
    final launcher = ref.read(proposalLauncherProvider);
    switch (action.kind) {
      case NextActionKind.sendOffer:
        if (_proposalOpen) return;
        _proposalOpen = true;
        try {
          await launcher.openOffer(
            context,
            creatorId: action.targetId,
            creatorName: entry.counterpart.name,
            photoUrl: entry.counterpart.photoUrl,
          );
        } finally {
          _proposalOpen = false;
        }
        if (mounted) ref.invalidate(keepListViewModelProvider);
      case NextActionKind.likeCreator:
        if (_proposalOpen) return;
        _proposalOpen = true;
        try {
          await launcher.openBrandProposal(
            context,
            creatorId: action.targetId,
            creatorName: entry.counterpart.name,
            photoUrl: entry.counterpart.photoUrl,
          );
        } finally {
          _proposalOpen = false;
        }
        if (mounted) ref.invalidate(keepListViewModelProvider);
      case NextActionKind.applyStore || NextActionKind.likeCampaign:
        final message = await _vm(_tab).sendNextAction(entry);
        if (mounted) showKeepToast(context, message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // 내 정보를 읽는 중에는 역할을 모른다. 브랜드용 제목이 잠깐 보였다 바뀌지 않게 읽는 동안은 제목을 비운다.
    final role = ref.watch(keepViewerRoleProvider);
    final provider = keepListViewModelProvider(_tab);
    final async = ref.watch(provider);
    final state = async.value;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(title: KeepTexts.heading, onBack: _leave),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.only(bottom: 32),
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 4, 24, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          header: true,
                          child: Text(
                            role == null ? '' : keepTitle(role),
                            style: canvasText(
                              26,
                              FontWeight.w900,
                              c.text,
                              spacingEm: -0.045,
                              height: 1.3,
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          KeepTexts.description,
                          style: canvasText(
                            14,
                            FontWeight.w400,
                            c.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                    child: _Tabs(
                      selected: _tab,
                      onChanged: (tab) => setState(() => _tab = tab),
                    ),
                  ),
                  const SizedBox(height: 14),
                  if (state != null && state.entries.isNotEmpty)
                    for (final entry in state.entries)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                        child: _EntryCard(
                          entry: entry,
                          busy: state.busyIds.contains(entry.id),
                          onEdit: () => _edit(entry),
                          onGreet: () => _greet(entry),
                          onViewContract: () => context.push(
                            AppRoutes.collaborationContract(
                              entry.collaborationId,
                            ),
                          ),
                          onNextStep: () => _nextStep(entry),
                        ),
                      )
                  else if (state != null)
                    const CoraStateView.empty(title: KeepTexts.emptyTitle)
                  else if (async.hasError)
                    CoraStateView.loadFailed(
                      title: KeepTexts.loadFailed,
                      onRetry: () => ref.invalidate(provider),
                    )
                  else
                    const CoraStateView.loading(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 탭 셋(높이 38, 좌우 14, 사이 6, 13 / 500). 고른 탭은 `surfaceSelected`, 나머지는 `surface`다.
class _Tabs extends StatelessWidget {
  const _Tabs({required this.selected, required this.onChanged});

  final KeepTab selected;
  final ValueChanged<KeepTab> onChanged;

  static const _labels = {
    KeepTab.all: KeepTexts.tabAll,
    KeepTab.completed: KeepTexts.tabCompleted,
    KeepTab.dropped: KeepTexts.tabDropped,
  };

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      label: KeepTexts.tabsLabel,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        clipBehavior: Clip.none,
        child: Row(
          spacing: 6,
          children: [
            for (final entry in _labels.entries)
              Semantics(
                container: true,
                button: true,
                selected: entry.key == selected,
                label: entry.value,
                onTap: () => onChanged(entry.key),
                child: ExcludeSemantics(
                  child: CoraPressable(
                    onTap: () => onChanged(entry.key),
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: entry.key == selected
                            ? c.surfaceSelected
                            : c.surface,
                        borderRadius: BorderRadius.circular(CoraRadius.pill),
                      ),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 38),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          child: Center(
                            widthFactor: 1,
                            child: Text(
                              entry.value,
                              style: canvasText(
                                13,
                                FontWeight.w500,
                                entry.key == selected
                                    ? c.onSurfaceSelected
                                    : c.text,
                              ),
                            ),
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

/// 줄 하나(안쪽 16, 모서리 24, `surface`). 위쪽(사진·이름·상태와 두 값)을 누르면 편집 시트가 열리고, 아래 버튼들은 따로 눌린다.
class _EntryCard extends StatelessWidget {
  const _EntryCard({
    required this.entry,
    required this.busy,
    required this.onEdit,
    required this.onGreet,
    required this.onViewContract,
    required this.onNextStep,
  });

  final KeepEntry entry;
  final bool busy;
  final VoidCallback onEdit;
  final VoidCallback onGreet;
  final VoidCallback onViewContract;
  final VoidCallback onNextStep;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final done = entry.kind == KeepKind.completed;
    final next = entry.nextAction;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.xl),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              container: true,
              button: true,
              label:
                  '${entry.counterpart.name}, ${statusLine(entry)}, ${KeepTexts.availableLabel} ${availableFromLabel(entry.availableFrom)}, ${KeepTexts.feeLabel} ${hopeFeeLabel(entry.hopeFee)}',
              onTap: onEdit,
              child: ExcludeSemantics(
                child: CoraPressable(
                  onTap: onEdit,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        spacing: 12,
                        children: [
                          _Avatar(counterpart: entry.counterpart),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  entry.counterpart.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: canvasText(
                                    16,
                                    FontWeight.w700,
                                    c.text,
                                  ),
                                ),
                                Text(
                                  statusLine(entry),
                                  style: canvasText(
                                    12,
                                    FontWeight.w400,
                                    c.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 16,
                        runSpacing: 4,
                        children: [
                          _Value(
                            label: KeepTexts.availableLabel,
                            value: availableFromLabel(entry.availableFrom),
                          ),
                          _Value(
                            label: KeepTexts.feeLabel,
                            value: hopeFeeLabel(entry.hopeFee),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            _RowButton(
              label: KeepTexts.makeGreeting,
              // 캔버스: 완료한 줄은 `surfaceMuted`(다크는 밝은 회색), 무산된 줄은 바탕색 알약이다.
              background: done ? c.surfaceMuted : c.background,
              foreground: done ? c.onSurfaceSelected : c.text,
              onTap: busy || !entry.canMakeGreeting ? null : onGreet,
              dimmed: !entry.canMakeGreeting,
            ),
            if (!entry.canMakeGreeting)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  KeepTexts.closedConversation,
                  textAlign: TextAlign.center,
                  style: canvasText(12, FontWeight.w400, c.textSecondary),
                ),
              ),
            if (entry.hasContract) ...[
              const SizedBox(height: 8),
              _RowButton(
                label: KeepTexts.viewContract,
                background: c.subtleAction,
                foreground: c.onSubtleAction,
                onTap: onViewContract,
              ),
            ],
            if (next != null) ...[
              const SizedBox(height: 8),
              _RowButton(
                label: nextActionLabel(next),
                background: c.accent,
                foreground: c.onAccent,
                weight: FontWeight.w700,
                onTap: busy ? null : onNextStep,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// 상대 사진(48 원). 사진이 없으면 이름 첫 글자를 이름에 따라 고른 바탕 위에 얹는다.
class _Avatar extends StatelessWidget {
  const _Avatar({required this.counterpart});

  final KeepCounterpart counterpart;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final url = counterpart.photoUrl;
    final name = counterpart.name;
    final tint =
        CoraRetroTokens.initialTints[name.runes.fold<int>(0, (a, r) => a + r) %
            CoraRetroTokens.initialTints.length];
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: 48,
        child: ClipOval(
          child: url != null && url.isNotEmpty
              ? CoraNetworkPhoto(
                  url: url,
                  background: CoraRetroTokens.coverFallback,
                  alignment: const Alignment(0.24, -0.2),
                )
              : ColoredBox(
                  color: tint,
                  child: Center(
                    child: Text(
                      name.isEmpty ? '' : String.fromCharCode(name.runes.first),
                      style: canvasText(17, FontWeight.w500, c.text),
                    ),
                  ),
                ),
        ),
      ),
    );
  }
}

/// `가능한 날 12월 1일 이후`처럼 이름은 보조색, 값은 본문색(13)이다.
class _Value extends StatelessWidget {
  const _Value({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: label,
            style: canvasText(13, FontWeight.w400, c.textSecondary),
          ),
          TextSpan(
            text: ' $value',
            style: canvasText(13, FontWeight.w400, c.text),
          ),
        ],
      ),
    );
  }
}

/// 줄 아래 알약 버튼(높이 46, 14 / 500). [onTap]이 null이면 꺼진 버튼이다.
class _RowButton extends StatelessWidget {
  const _RowButton({
    required this.label,
    required this.background,
    required this.foreground,
    required this.onTap,
    this.weight = FontWeight.w500,
    this.dimmed = false,
  });

  final String label;
  final Color background;
  final Color foreground;
  final VoidCallback? onTap;
  final FontWeight weight;
  final bool dimmed;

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
            opacity: dimmed ? 0.5 : 1,
            child: SizedBox(
              height: 46,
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
                        style: canvasText(14, weight, foreground),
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

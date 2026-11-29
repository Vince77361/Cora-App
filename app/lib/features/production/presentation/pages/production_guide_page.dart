import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_step_header.dart' show CoraBackButton;
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';
import '../viewmodels/production_guide_view_model.dart';
import '../widgets/guide_columns.dart';
import '../widgets/revision_confirm_sheet.dart';
import '../widgets/scene_editor.dart';

/// 13 기획 가이드(Guide / DarkGuide): 계약에 묶인 합의 버전 아래에 `브랜드가 정해요` / `내가 정해요` 두 열과
/// `장면 흐름 제안`, 아래에 `나만 보는 초안 저장` / `브랜드에 검토 요청` 버튼 둘이 있다. 브랜드는 같은 화면을 읽기
/// 전용으로 보고(열 머리 `크리에이터가 정해요`), 방향 수정을 한 번 요청할 수 있다.
class ProductionGuidePage extends ConsumerWidget {
  const ProductionGuidePage({super.key, required this.collaborationId});

  final String collaborationId;

  void _leave(BuildContext context) {
    if (context.canPop()) {
      context.pop();
    } else {
      // 협업 진행 화면(07)은 광고주 통합으로 지웠다. 돌아갈 곳이 없으면 시작 화면이다.
      context.go(AppRoutes.splash);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = productionGuideViewModelProvider(collaborationId);
    final async = ref.watch(provider);
    final state = async.value;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Header(onBack: () => _leave(context)),
            Expanded(
              child: state != null
                  ? _Content(collaborationId: collaborationId, state: state)
                  : async.hasError
                  ? CoraStateView.loadFailed(
                      title: GuideTexts.loadFailed,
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

/// 머리: 높이 60, 좌우 8, 뒤로 가기(44) 뒤에 간격 4, 제목 `기획 가이드`(17 / 700).
class _Header extends StatelessWidget {
  const _Header({required this.onBack});

  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      height: 60,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Row(
          spacing: 4,
          children: [
            CoraBackButton(onPressed: onBack),
            Expanded(
              child: Semantics(
                header: true,
                child: Text(
                  GuideTexts.heading,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: canvasText(17, FontWeight.w700, c.text),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Content extends ConsumerWidget {
  const _Content({required this.collaborationId, required this.state});

  final String collaborationId;
  final ProductionGuideState state;

  ProductionGuideViewModel _vm(WidgetRef ref) =>
      ref.read(productionGuideViewModelProvider(collaborationId).notifier);

  Future<void> _requestRevision(BuildContext context, WidgetRef ref) async {
    final ok = await showRevisionConfirmSheet(context);
    if (ok == true) await _vm(ref).requestRevision();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final guide = state.guide;
    final vm = _vm(ref);
    final waiting = guide.isBrand && state.scenes.isEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: GestureDetector(
            behavior: HitTestBehavior.translucent,
            onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.only(bottom: 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (guide.revisionPending)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                      child: _RevisionBanner(),
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          guideHeaderLine(guide.termsVersion, guide.title),
                          style: canvasText(
                            13,
                            FontWeight.w400,
                            c.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Semantics(
                          header: true,
                          child: Text(
                            GuideTexts.tagline,
                            style: canvasText(
                              24,
                              FontWeight.w900,
                              c.text,
                              spacingEm: -0.04,
                              height: 1.3,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  GuideColumns(
                    leftTitle: GuideTexts.brandColumn,
                    rightTitle: guide.isBrand
                        ? GuideTexts.creatorColumnForBrand
                        : GuideTexts.creatorOwnColumn,
                    left: guide.brandDecides,
                    right: guide.creatorDecides,
                  ),
                  const SizedBox(height: 28),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                    child: Semantics(
                      header: true,
                      child: Text(
                        GuideTexts.scenesHeading,
                        style: canvasText(15, FontWeight.w500, c.text),
                      ),
                    ),
                  ),
                  if (waiting)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      child: Text(
                        GuideTexts.brandWaiting,
                        style: canvasText(
                          14,
                          FontWeight.w400,
                          c.textSecondary,
                          height: 1.45,
                        ),
                      ),
                    )
                  else
                    SceneEditor(
                      scenes: state.scenes,
                      editable: guide.canEdit,
                      canAdd: state.canAddScene,
                      canRemove: state.canRemoveScene,
                      onRename: vm.renameScene,
                      onMove: vm.moveScene,
                      onRemove: vm.removeScene,
                      onAdd: vm.addScene,
                    ),
                ],
              ),
            ),
          ),
        ),
        _ActionBar(
          state: state,
          onSaveDraft: vm.saveDraft,
          onRequestReview: vm.requestReview,
          onRequestRevision: () => _requestRevision(context, ref),
        ),
      ],
    );
  }
}

/// 방향 수정 요청이 와 있을 때 맨 위 띠(캔버스 밖): `surface` 바탕, 둥근 14, 글자 13 / 500.
class _RevisionBanner extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(CoraRadius.sm),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Text(
            GuideTexts.revisionBanner,
            style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
          ),
        ),
      ),
    );
  }
}

/// 아래 버튼 줄(캔버스 `bottom: 0; padding: 12px 16px 24px`). 크리에이터는 버튼 둘(너비 비 1 : 1.3, 높이 54, 간격
/// 8)이고 더 고칠 수 없으면 꺼진 버튼 하나다. 브랜드는 방향 수정을 요청할 수 있을 때만 버튼 하나가 있다. 결과
/// 안내(저장했어요 등)는 버튼 바로 위에 보인다.
class _ActionBar extends StatelessWidget {
  const _ActionBar({
    required this.state,
    required this.onSaveDraft,
    required this.onRequestReview,
    required this.onRequestRevision,
  });

  final ProductionGuideState state;
  final Future<bool> Function() onSaveDraft;
  final Future<bool> Function() onRequestReview;
  final VoidCallback onRequestRevision;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final guide = state.guide;
    final notice = state.notice;
    final Widget? buttons;
    if (guide.isBrand) {
      buttons = guide.canRequestRevision
          ? _PillButton(
              label: GuideTexts.requestRevision,
              onTap: state.busy ? null : onRequestRevision,
              background: c.subtleAction,
              foreground: c.onSubtleAction,
              weight: FontWeight.w500,
            )
          : null;
    } else if (!guide.canEdit) {
      buttons = _PillButton(
        label: GuideTexts.reviewLocked,
        onTap: null,
        background: c.line,
        foreground: c.textSecondary,
        weight: FontWeight.w500,
      );
    } else {
      final ready = state.canSubmit;
      buttons = Row(
        spacing: 8,
        children: [
          Expanded(
            flex: 10,
            child: _PillButton(
              label: GuideTexts.saveDraft,
              onTap: ready ? () => onSaveDraft() : null,
              background: ready ? c.subtleAction : c.line,
              foreground: ready ? c.onSubtleAction : c.textSecondary,
              weight: FontWeight.w500,
            ),
          ),
          Expanded(
            flex: 13,
            child: _PillButton(
              label: GuideTexts.requestReview,
              onTap: ready ? () => onRequestReview() : null,
              background: ready ? c.accent : c.line,
              foreground: ready ? c.onAccent : c.textSecondary,
              weight: ready ? FontWeight.w700 : FontWeight.w500,
            ),
          ),
        ],
      );
    }
    if (buttons == null && notice == null) return const SizedBox.shrink();
    final bottom = math.max(24.0, MediaQuery.viewPaddingOf(context).bottom);
    return ColoredBox(
      color: c.background,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 12, 16, bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (notice != null)
              Padding(
                padding: EdgeInsets.only(bottom: buttons == null ? 0 : 10),
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    notice,
                    textAlign: TextAlign.center,
                    style: canvasText(
                      13,
                      FontWeight.w500,
                      c.text,
                      height: 1.45,
                    ),
                  ),
                ),
              ),
            ?buttons,
          ],
        ),
      ),
    );
  }
}

/// 알약 버튼(캔버스 `height: 54`, 글자 15). [onTap]이 null이면 꺼진 버튼이다. 큰 글자에서도 한 줄에 맞게
/// 글자를 줄인다.
class _PillButton extends StatelessWidget {
  const _PillButton({
    required this.label,
    required this.onTap,
    required this.background,
    required this.foreground,
    required this.weight,
  });

  final String label;
  final VoidCallback? onTap;
  final Color background;
  final Color foreground;
  final FontWeight weight;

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
          child: SizedBox(
            height: 54,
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
                      style: canvasText(15, weight, foreground),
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

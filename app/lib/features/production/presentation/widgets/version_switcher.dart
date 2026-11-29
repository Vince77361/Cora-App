// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../domain/draft_overview.dart';
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';

/// 머리 오른쪽 위의 판본 고르기(`v2 ▾`). 누르면 `v1` `v2`… 목록이 올라온다. 지난 판본은 읽기만 한다.
class VersionSwitcher extends StatelessWidget {
  const VersionSwitcher({
    super.key,
    required this.versions,
    required this.currentId,
    required this.currentVersion,
    required this.onPick,
  });

  final List<DraftVersionSummary> versions;
  final String currentId;
  final int currentVersion;
  final ValueChanged<String> onPick;

  Future<void> _open(BuildContext context) async {
    final c = context.colors;
    final id = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      backgroundColor: c.background,
      barrierColor: c.scrim.withValues(alpha: 0.4),
      elevation: 0,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(CoraRadius.xxl),
        ),
      ),
      builder: (sheet) {
        final bottom = math.max(24.0, MediaQuery.viewPaddingOf(sheet).bottom);
        return Padding(
          padding: EdgeInsets.fromLTRB(16, 20, 16, bottom),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final v in versions.reversed)
                _VersionRow(
                  summary: v,
                  selected: v.id == currentId,
                  onTap: () => Navigator.of(sheet).pop(v.id),
                ),
            ],
          ),
        );
      },
    );
    if (id != null && id != currentId) onPick(id);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      label: DraftTexts.versionPickerLabel,
      value: versionLabel(currentVersion),
      onTap: () => _open(context),
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => _open(context),
          child: Padding(
            padding: const EdgeInsets.only(right: 8),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(10, 0, 6, 0),
                child: SizedBox(
                  height: 32,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        versionLabel(currentVersion),
                        style: canvasText(12, FontWeight.w500, c.text),
                      ),
                      Icon(
                        Icons.expand_more_rounded,
                        size: 16,
                        color: c.textSecondary,
                      ),
                    ],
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

class _VersionRow extends StatelessWidget {
  const _VersionRow({
    required this.summary,
    required this.selected,
    required this.onTap,
  });

  final DraftVersionSummary summary;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      label: versionLabel(summary.version),
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: selected ? c.surface : null,
              borderRadius: BorderRadius.circular(CoraRadius.sm),
            ),
            child: SizedBox(
              height: 52,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    versionLabel(summary.version),
                    style: canvasText(
                      15,
                      selected ? FontWeight.w700 : FontWeight.w500,
                      c.text,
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

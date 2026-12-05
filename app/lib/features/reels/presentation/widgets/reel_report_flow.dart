import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../reports/presentation/report_sheet.dart';
import '../reels_text.dart';

/// 칸의 `더보기`를 누르면 올라오는 메뉴(`신고하기` 하나)에서 신고 시트까지 잇는다. 돌려주는 값은 "그 칸을
/// 목록에서 빼도 되는가"다(접수했거나 이미 신고했거나 게시물이 이미 없을 때 true, 닫으면 false).
Future<bool> reportFromMore(
  BuildContext context, {
  required String postId,
}) async {
  final c = context.colors;
  // 결과 안내가 칸 맨 아래의 `제안하기`를 3초 동안 가리지 않게, 그 버튼(높이 + 위아래 여백 16씩) 위로 띄운다.
  final toastClearance =
      CoraPrimaryButton.height + 32 + MediaQuery.viewPaddingOf(context).bottom;
  final picked = await showModalBottomSheet<bool>(
    context: context,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    barrierColor: c.scrim.withValues(alpha: 0.4),
    elevation: 0,
    showDragHandle: false,
    builder: (context) => const _MoreMenu(),
  );
  if (picked != true || !context.mounted) return false;
  return showReportSheet(
    context,
    postId: postId,
    bottomClearance: toastClearance,
  );
}

class _MoreMenu extends StatelessWidget {
  const _MoreMenu();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(16.0, MediaQuery.viewPaddingOf(context).bottom);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.background,
        borderRadius: const BorderRadius.vertical(
          top: Radius.circular(CoraRadius.xxl),
        ),
      ),
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 12, 16, bottom),
        child: Semantics(
          container: true,
          button: true,
          excludeSemantics: true,
          label: ReelsTexts.report,
          onTap: () => Navigator.of(context).pop(true),
          child: CoraPressable(
            onTap: () => Navigator.of(context).pop(true),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 56),
              child: Align(
                alignment: Alignment.centerLeft,
                // 높이 계수가 없으면 Align이 시트의 최대 높이까지 늘어나 메뉴가 화면의 절반을 차지한다.
                heightFactor: 1,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Text(
                    ReelsTexts.report,
                    style: CoraTextStyles.bodyLarge.copyWith(
                      fontWeight: FontWeight.w400,
                      color: c.text,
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

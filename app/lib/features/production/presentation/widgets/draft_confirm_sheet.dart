import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';

/// 짧은 확인 시트(캔버스 밖): 글 한 덩이, 주 버튼 `yes`, 보조 버튼 `no`. `yes`면 true, `no`나 바깥을 누르면 null이다.
/// 시트는 자기만 닫는다. 기존 짧은 확인(취소·거절 시트)과 같은 작은 `showModalBottomSheet`다.
Future<bool?> showDraftConfirmSheet(
  BuildContext context, {
  required String message,
  required String yes,
  required String no,
}) {
  FocusManager.instance.primaryFocus?.unfocus();
  final c = context.colors;
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: c.background,
    barrierColor: c.scrim.withValues(alpha: 0.4),
    elevation: 0,
    showDragHandle: false,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(CoraRadius.xxl)),
    ),
    builder: (sheetContext) {
      final bottom = math.max(
        32.0,
        MediaQuery.viewPaddingOf(sheetContext).bottom,
      );
      return Padding(
        padding: EdgeInsets.fromLTRB(16, 28, 16, bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Semantics(
                header: true,
                liveRegion: true,
                child: Text(
                  message,
                  style: CoraTextStyles.heading.copyWith(color: c.text),
                ),
              ),
            ),
            const SizedBox(height: 20),
            CoraPrimaryButton(
              label: yes,
              onPressed: () => Navigator.of(sheetContext).pop(true),
            ),
            const SizedBox(height: 8),
            CoraSecondaryButton(
              label: no,
              onPressed: () => Navigator.of(sheetContext).pop(),
            ),
          ],
        ),
      );
    },
  );
}

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';

/// 잠깐 떴다 사라지는 안내(캔버스 밖). 화면을 닫은 뒤에도 이전 화면 위에 남도록 앱 전체의 `ScaffoldMessenger`에 띄운다.
void showKeepToast(BuildContext context, String text) {
  final c = context.colors;
  ScaffoldMessenger.of(context)
    ..clearSnackBars()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        backgroundColor: c.text,
        duration: const Duration(seconds: 3),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(CoraRadius.pill),
        ),
        content: Semantics(
          liveRegion: true,
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: CoraTextStyles.bodySmall.copyWith(color: c.background),
          ),
        ),
      ),
    );
}

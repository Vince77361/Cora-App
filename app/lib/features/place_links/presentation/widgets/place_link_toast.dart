import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';

/// 확인 카드에 답하지 못했을 때 잠깐 떴다 사라지는 안내(캔버스 밖). 시트나 화면이 닫힌 뒤에도 남도록 앱 전체의
/// `ScaffoldMessenger`에 띄운다. 모양은 보관함의 안내와 같다.
void showPlaceLinkToast(BuildContext context, String text) {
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

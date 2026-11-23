import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../production_text.dart';

/// 브랜드의 `방향 수정 요청`을 누르면 올라오는 확인 시트(캔버스 밖). `요청하기`면 true, `취소`나 바깥을 누르면
/// null을 돌려준다. 시트는 자기만 닫고, 요청을 보내는 일은 부른 쪽이 한다.
Future<bool?> showRevisionConfirmSheet(BuildContext context) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<bool>(
    CoraTransitions.sheet<bool>(
      const RevisionConfirmSheet(),
    ).createRoute(context),
  );
}

class RevisionConfirmSheet extends StatelessWidget {
  const RevisionConfirmSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Material(
      color: Colors.transparent,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 28, 16, bottom),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Semantics(
                header: true,
                liveRegion: true,
                child: Text(
                  GuideTexts.revisionConfirm,
                  style: CoraTextStyles.heading.copyWith(color: c.text),
                ),
              ),
            ),
            const Spacer(),
            CoraPrimaryButton(
              label: GuideTexts.revisionConfirmYes,
              onPressed: () => Navigator.of(context).pop(true),
            ),
            const SizedBox(height: 8),
            CoraSecondaryButton(
              label: GuideTexts.revisionConfirmNo,
              onPressed: () => Navigator.of(context).pop(),
            ),
          ],
        ),
      ),
    );
  }
}

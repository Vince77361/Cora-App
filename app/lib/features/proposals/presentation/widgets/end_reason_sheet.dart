import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../domain/proposal.dart';
import '../proposal_text.dart';

/// 제안을 끝내는 이유를 고르는 시트(`제안 종료`·`거절`·`제안 취소`가 연다). 캔버스에 없는 화면이라 기존 시트와
/// 같은 모양(제목 19/700, 좌우 16)에 선택지 네 개를 세로로 놓았다. 하나를 고르면 시트가 닫히며 그 사유를
/// 돌려준다. 시트 밖을 눌러 닫으면 null이다.
///
/// 받은 오퍼(A6)의 `거절`도 같은 시트를 쓴다. 거절은 30초 안에 되돌릴 수 있고 이유가 광고주에게 보이지 않아
/// 설명과 넷째 선택지 문구가 다르므로 [description]·[noReasonLabel]로 바꿔 넣는다. 모양을 한 곳에서 맞추려고
/// 시트를 둘로 나누지 않았다.
Future<EndReason?> showEndReasonSheet(
  BuildContext context, {
  required String title,
  String description = EndReasonSheet.defaultDescription,
  String? noReasonLabel,
}) {
  final c = context.colors;
  return showModalBottomSheet<EndReason>(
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
    builder: (_) => EndReasonSheet(
      title: title,
      description: description,
      noReasonLabel: noReasonLabel,
    ),
  );
}

class EndReasonSheet extends StatelessWidget {
  const EndReasonSheet({
    super.key,
    required this.title,
    this.description = defaultDescription,
    this.noReasonLabel,
  });

  final String title;
  final String description;

  /// `이유 없이 …` 선택지의 문구. 없으면 [endReasonLabel]의 `이유 없이 종료`다.
  final String? noReasonLabel;

  static const defaultDescription = '이유를 고르면 바로 끝나요. 끝난 제안은 되돌릴 수 없어요.';

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 28, 16, bottom),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Semantics(
                header: true,
                child: Text(
                  title,
                  style: CoraTextStyles.heading.copyWith(color: c.text),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 4, 8, 16),
              child: Text(
                description,
                style: CoraTextStyles.bodySmall.copyWith(
                  color: c.textSecondary,
                ),
              ),
            ),
            for (final reason in EndReason.values) ...[
              CoraSecondaryButton(
                label: reason == EndReason.noReason
                    ? (noReasonLabel ?? endReasonLabel(reason))
                    : endReasonLabel(reason),
                onPressed: () => Navigator.of(context).pop(reason),
              ),
              if (reason != EndReason.values.last) const SizedBox(height: 8),
            ],
          ],
        ),
      ),
    );
  }
}

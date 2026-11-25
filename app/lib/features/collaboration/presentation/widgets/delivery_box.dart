import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../store_collaboration_text.dart';

/// 사장님 진행 화면(S19)의 납품 확인 상자(설계 4.6): 제목, 올라온 링크, 자동 확인 안내, `문제가 있어요`(보조)와
/// `납품 확인`(주). 단계 막대에 칸을 더하지 않고 이 상자가 사장님의 할 일을 말한다(R7).
///
/// 보관 상자와 같은 `surface` 칸이다. 그 안의 보조 단추는 `subtle`이라야 바탕과 구별된다.
class DeliveryBox extends StatelessWidget {
  const DeliveryBox({
    super.key,
    required this.url,
    required this.confirmDueAt,
    required this.busy,
    required this.onOpenLink,
    required this.onDispute,
    required this.onConfirm,
  });

  final String url;
  final DateTime confirmDueAt;

  /// 보내는 중이면 두 단추를 끈다(두 번 눌러 확인과 이의가 겹치지 않게).
  final bool busy;
  final VoidCallback onOpenLink;
  final VoidCallback onDispute;
  final VoidCallback onConfirm;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.xxl),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(
                deliveryBoxTitle,
                style: CoraTextStyles.heading.copyWith(color: c.text),
              ),
            ),
            const SizedBox(height: 12),
            _LinkRow(url: url, onTap: onOpenLink),
            const SizedBox(height: 12),
            Text(
              deliveryBoxNote(confirmDueAt),
              style: CoraTextStyles.bodySmall.copyWith(color: c.textSecondary),
            ),
            const SizedBox(height: 18),
            Row(
              spacing: 8,
              children: [
                Expanded(
                  flex: 10,
                  child: CoraSecondaryButton(
                    label: deliveryDispute,
                    tone: CoraSecondaryTone.subtle,
                    fitLabel: true,
                    onPressed: busy ? null : onDispute,
                  ),
                ),
                Expanded(
                  flex: 10,
                  child: CoraPrimaryButton(
                    label: deliveryConfirm,
                    fitLabel: true,
                    onPressed: busy ? null : onConfirm,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// 올라온 링크 줄. 누르면 바깥 브라우저로 열린다(열 수 없는 링크의 안내는 화면이 한다).
class _LinkRow extends StatelessWidget {
  const _LinkRow({required this.url, required this.onTap});

  final String url;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      link: true,
      label: url,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.background,
                borderRadius: BorderRadius.circular(CoraRadius.sm),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                child: Text(
                  url,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: CoraTextStyles.bodySmall.copyWith(
                    color: c.text,
                    decoration: TextDecoration.underline,
                    decorationColor: c.textSecondary,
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

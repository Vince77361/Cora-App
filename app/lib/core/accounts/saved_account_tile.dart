import 'package:flutter/material.dart';

import '../theme/cora_colors.dart';
import '../theme/cora_shapes.dart';
import '../theme/cora_text_styles.dart';
import '../ui/cora_pressable.dart';
import 'account_texts.dart';
import 'saved_account.dart';

/// 저장된 계정 한 줄: 가린 전화번호, 그 아래 역할. [current]이면 오른쪽에 체크 표시가 있다.
/// [filled]이면 `surface` 색 둥근 상자로 그린다(로그인 첫 화면). 아니면 바탕 위의 목록 줄이다(시트).
class SavedAccountTile extends StatelessWidget {
  const SavedAccountTile({
    super.key,
    required this.account,
    required this.onTap,
    this.current = false,
    this.filled = false,
  });

  final SavedAccount account;
  final VoidCallback? onTap;
  final bool current;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final phone = account.maskedPhone ?? AccountTexts.noPhone;
    final role = AccountTexts.roleLabel(account.role);
    final row = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Padding(
        padding: EdgeInsets.symmetric(
          horizontal: filled ? 20 : 24,
          vertical: 8,
        ),
        child: Row(
          spacing: 12,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    phone,
                    style: CoraTextStyles.buttonMedium.copyWith(color: c.text),
                  ),
                  Text(
                    role,
                    style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
                  ),
                ],
              ),
            ),
            if (current)
              CustomPaint(
                size: const Size.square(20),
                painter: _CheckPainter(c.text),
              ),
          ],
        ),
      ),
    );
    return Semantics(
      container: true,
      button: true,
      selected: current,
      label:
          '$phone, $role${current ? ', ${AccountTexts.currentAccount}' : ''}',
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: filled
              ? DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(CoraRadius.xl),
                  ),
                  child: row,
                )
              : row,
        ),
      ),
    );
  }
}

/// 체크 표시: viewBox 24 기준 `M5 12.5l4.5 4.5L19 7.5`, 선 2.4, 둥근 끝.
class _CheckPainter extends CustomPainter {
  const _CheckPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    canvas.drawPath(
      Path()
        ..moveTo(5 * k, 12.5 * k)
        ..lineTo(9.5 * k, 17 * k)
        ..lineTo(19 * k, 7.5 * k),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.4 * k
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_CheckPainter old) => old.color != color;
}

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../principles/domain/principles.dart';
import '../edit_profile_text.dart';

/// 희망 제작비 구간 넷 가운데 하나를 고르는 시트(캔버스 밖). 고르면 그 구간, 그냥 닫으면 null이다. 모양은 활동 지역
/// 시트(시·도 고르기)를 따른다.
Future<FeeBand?> showFeeBandSheet(
  BuildContext context, {
  required FeeBand? selected,
}) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<FeeBand>(
    CoraTransitions.sheet<FeeBand>(
      FeeBandSheet(selected: selected),
    ).createRoute(context),
  );
}

class FeeBandSheet extends StatelessWidget {
  const FeeBandSheet({super.key, required this.selected});

  final FeeBand? selected;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Material(
      color: Colors.transparent,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 8),
            child: Semantics(
              header: true,
              child: Text(
                EditProfileText.feeSheetTitle,
                style: CoraTextStyles.heading.copyWith(color: c.text),
              ),
            ),
          ),
          Expanded(
            child: ListView(
              padding: EdgeInsets.fromLTRB(8, 0, 8, bottom),
              children: [
                for (final band in FeeBand.values)
                  _BandRow(
                    label: feeBandStartLabel(band),
                    selected: band == selected,
                    onTap: () => Navigator.of(context).pop<FeeBand>(band),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _BandRow extends StatelessWidget {
  const _BandRow({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    label,
                    style: CoraTextStyles.bodyLarge.copyWith(color: c.text),
                  ),
                ),
                if (selected)
                  CustomPaint(
                    size: const Size.square(18),
                    painter: _CheckPainter(c.text),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 체크 표시(viewBox 24, 두께 2.4, 둥근 끝). 활동 지역 시트의 것과 같다.
class _CheckPainter extends CustomPainter {
  const _CheckPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4 * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      Path()
        ..moveTo(5 * k, 12 * k)
        ..relativeLineTo(5 * k, 5 * k)
        ..relativeLineTo(9 * k, -10 * k),
      paint,
    );
  }

  @override
  bool shouldRepaint(_CheckPainter old) => old.color != color;
}

// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/canvas_text.dart';

/// 알약 버튼(캔버스 14의 `height: 56`, 13의 `54`, 글자 15~16). [onTap]이 null이면 꺼진 버튼이다. 큰 글자에서도
/// 한 줄에 맞게 글자를 줄인다.
class DraftPillButton extends StatelessWidget {
  const DraftPillButton({
    super.key,
    required this.label,
    required this.onTap,
    required this.background,
    required this.foreground,
    this.weight = FontWeight.w500,
    this.height = 54,
    this.fontSize = 15,
  });

  final String label;
  final VoidCallback? onTap;
  final Color background;
  final Color foreground;
  final FontWeight weight;
  final double height;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: SizedBox(
            height: height,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: background,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      label,
                      maxLines: 1,
                      style: canvasText(fontSize, weight, foreground),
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

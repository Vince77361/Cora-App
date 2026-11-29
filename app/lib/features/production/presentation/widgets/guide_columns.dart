// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/canvas_text.dart';

/// 13의 두 열 표(Guide `grid-template-columns: repeat(2, 1fr)`, 간격 8). 위 머리 한 줄과 같은 번호의 두 칸이
/// 한 줄이다(칸 높이가 같다). 왼쪽 머리는 보조색, 오른쪽 머리는 본문색이다. 열 길이가 다르면 짧은 쪽의 칸을
/// 비운다.
class GuideColumns extends StatelessWidget {
  const GuideColumns({
    super.key,
    required this.leftTitle,
    required this.rightTitle,
    required this.left,
    required this.right,
  });

  final String leftTitle;
  final String rightTitle;
  final List<String> left;
  final List<String> right;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final rows = left.length > right.length ? left.length : right.length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
      child: Column(
        spacing: 8,
        children: [
          Row(
            spacing: 8,
            children: [
              Expanded(child: _Title(leftTitle, c.textSecondary)),
              Expanded(child: _Title(rightTitle, c.text)),
            ],
          ),
          for (var i = 0; i < rows; i++)
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 8,
                children: [
                  Expanded(child: _Cell(i < left.length ? left[i] : null)),
                  Expanded(child: _Cell(i < right.length ? right[i] : null)),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _Title extends StatelessWidget {
  const _Title(this.text, this.color);

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    child: Text(text, style: canvasText(13, FontWeight.w500, color)),
  );
}

/// 칸: 안쪽 14·12, 둥근 14, `surface`, 글자 14 / 줄 높이 1.45. [text]가 null이면 빈 자리다.
class _Cell extends StatelessWidget {
  const _Cell(this.text);

  final String? text;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    if (text == null) return const SizedBox.shrink();
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.sm),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
        child: Text(
          text!,
          style: canvasText(14, FontWeight.w400, c.text, height: 1.45),
        ),
      ),
    );
  }
}

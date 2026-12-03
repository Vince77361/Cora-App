import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/cora_colors.dart';
import '../theme/cora_shapes.dart';
import '../theme/cora_text_styles.dart';
import 'cora_pressable.dart';

/// 입력 칸(NEditProfile 칸과 같은 모양): 모서리 20, `surface` 바탕, 안쪽 14/18, 라벨 12 보조색 →
/// 4 → 값 16. 캔버스에 없는 화면(링크 제출, 계좌, 인스타그램 아이디)이 같은 칸을 쓴다.
class CoraFieldBox extends StatefulWidget {
  const CoraFieldBox({
    super.key,
    required this.label,
    required this.controller,
    required this.onChanged,
    this.fieldKey,
    this.maxLength,
    this.keyboardType = TextInputType.text,
    this.inputFormatters = const [],
    this.autofillHints,
    this.enabled = true,
    this.onSubmitted,
    this.textInputAction = TextInputAction.done,
    this.minLines,
    this.maxLines = 1,
    this.hint,
    this.valueStyle,
  });

  final String label;
  final TextEditingController controller;
  final ValueChanged<String> onChanged;
  final Key? fieldKey;
  final int? maxLength;
  final TextInputType keyboardType;
  final List<TextInputFormatter> inputFormatters;
  final Iterable<String>? autofillHints;
  final bool enabled;
  final ValueChanged<String>? onSubmitted;
  final TextInputAction textInputAction;

  /// 여러 줄 입력(이의 사유처럼 긴 글). 기본은 한 줄이다. [maxLines]를 null로 두면 줄 수에 제한이 없다.
  final int? minLines;
  final int? maxLines;

  /// 비어 있을 때 보조 색으로 보이는 예시 글(예: `예: 느린 결, 일상의 주얼리`).
  final String? hint;

  /// 값 글자 모양. 비우면 16/400이다. E6 `소개`는 15에 줄 높이 1.55라 이것으로 바꾼다. 색은 늘 `text`다.
  final TextStyle? valueStyle;

  @override
  State<CoraFieldBox> createState() => _CoraFieldBoxState();
}

class _CoraFieldBoxState extends State<CoraFieldBox> {
  static final _defaultValueStyle = CoraTextStyles.bodyLarge.copyWith(
    fontWeight: FontWeight.w400,
  );

  final _focus = FocusNode();

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // 칸 어디를 눌러도 입력이 시작되게 한다(라벨과 안쪽 여백까지가 칸이다).
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.enabled ? _focus.requestFocus : null,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(CoraRadius.field),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
          child: MergeSemantics(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.label,
                  style: CoraTextStyles.fieldLabel.copyWith(
                    color: c.textSecondary,
                  ),
                ),
                const SizedBox(height: 4),
                TextField(
                  key: widget.fieldKey,
                  focusNode: _focus,
                  controller: widget.controller,
                  onChanged: widget.onChanged,
                  onSubmitted: widget.onSubmitted,
                  enabled: widget.enabled,
                  keyboardType: widget.keyboardType,
                  textInputAction: widget.textInputAction,
                  minLines: widget.minLines,
                  maxLines: widget.maxLines,
                  autofillHints: widget.autofillHints,
                  style: (widget.valueStyle ?? _defaultValueStyle).copyWith(
                    color: c.text,
                  ),
                  cursorColor: c.text,
                  inputFormatters: [
                    ?(widget.maxLength == null
                        ? null
                        : LengthLimitingTextInputFormatter(widget.maxLength)),
                    ...widget.inputFormatters,
                  ],
                  decoration: InputDecoration(
                    hintText: widget.hint,
                    hintStyle: (widget.valueStyle ?? _defaultValueStyle)
                        .copyWith(color: c.textSecondary),
                    isCollapsed: true,
                    isDense: true,
                    contentPadding: EdgeInsets.zero,
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    disabledBorder: InputBorder.none,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 목록에서 고르는 칸. [CoraFieldBox]와 같은 모양이고 오른쪽에 아래 화살표가 있다.
class CoraPickBox extends StatelessWidget {
  const CoraPickBox({
    super.key,
    required this.label,
    required this.value,
    required this.placeholder,
    required this.onTap,
  });

  final String label;
  final String? value;
  final String placeholder;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final valueStyle = CoraTextStyles.bodyLarge.copyWith(
      fontWeight: FontWeight.w400,
      color: value == null ? c.textSecondary : c.text,
    );
    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.field),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          label,
                          style: CoraTextStyles.fieldLabel.copyWith(
                            color: c.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(value ?? placeholder, style: valueStyle),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  CustomPaint(
                    size: const Size.square(18),
                    painter: _ChevronDownPainter(c.textSecondary),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// SVG `M6 9l6 6 6-6`(viewBox 24, 선 2.2, 둥근 끝)을 18로 줄여 그린다.
class _ChevronDownPainter extends CustomPainter {
  const _ChevronDownPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    canvas.drawPath(
      Path()
        ..moveTo(6, 9)
        ..lineTo(12, 15)
        ..lineTo(18, 9),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_ChevronDownPainter old) => old.color != color;
}

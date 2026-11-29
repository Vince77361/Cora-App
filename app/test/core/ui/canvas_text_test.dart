import 'package:cora/core/ui/canvas_text.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('canvasText keeps the given size and weight on the canvas font', () {
    const color = Color(0xFF123456);
    final style = canvasText(15, FontWeight.w600, color, spacingEm: -0.02);

    // 옮기기 전(negotiation/presentation/widgets/canvas_text.dart)과 같은 값이어야 한다.
    expect(style.fontSize, 15);
    expect(style.fontWeight, FontWeight.w600);
    expect(style.fontFamily, 'NotoSansKR');
    expect(style.letterSpacing, closeTo(-0.3, 1e-9));
    expect(style.height, 1.448);
    expect(style.color, color);
  });
}

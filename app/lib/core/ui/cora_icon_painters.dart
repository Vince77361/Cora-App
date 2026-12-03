import 'package:flutter/widgets.dart';

/// 캔버스의 카메라 아이콘(NEditProfile `사진 바꾸기`): viewBox 24, 두께 2, `M4 8h3l2-3h6l2 3h3v11H4z`와
/// 중심 (12,13) 반지름 3.5 원. 크리에이터 프로필 만들기·수정이 함께 쓴다.
class CoraCameraPainter extends CustomPainter {
  const CoraCameraPainter(this.color);

  final Color color;

  /// 본체 선(몸통과 위로 솟은 렌즈 덮개). SVG 경로를 한 변이 [size]인 칸에 맞춰 옮긴 것이다. 오른쪽 위 모서리는
  /// x=20이고 거기서 곧장 아래(`v11`)로 내려온다.
  static Path bodyPath(double size) {
    final k = size / 24;
    return Path()
      ..moveTo(4 * k, 8 * k)
      ..relativeLineTo(3 * k, 0)
      ..relativeLineTo(2 * k, -3 * k)
      ..relativeLineTo(6 * k, 0)
      ..relativeLineTo(2 * k, 3 * k)
      ..relativeLineTo(3 * k, 0)
      ..relativeLineTo(0, 11 * k)
      ..lineTo(4 * k, 19 * k)
      ..close();
  }

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * k
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(bodyPath(size.width), paint);
    canvas.drawCircle(Offset(12 * k, 13 * k), 3.5 * k, paint);
  }

  @override
  bool shouldRepaint(CoraCameraPainter old) => old.color != color;
}

/// 고른 줄 끝의 체크 표시: viewBox 24, 두께 2.4, 둥근 끝, `M5 12l5 5 9-10`.
class CoraCheckPainter extends CustomPainter {
  const CoraCheckPainter(this.color);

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
  bool shouldRepaint(CoraCheckPainter old) => old.color != color;
}

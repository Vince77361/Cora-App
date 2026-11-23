import 'package:flutter/material.dart';

/// 캔버스의 SVG 아이콘을 같은 경로로 그린다(viewBox 24를 크기에 맞춰 늘린다).
class StoreIconPainter extends CustomPainter {
  const StoreIconPainter._(this._draw, this.color, this.width);

  /// 링크를 찾았다는 체크(NStoreLink): `M5 12l5 5 9-10`, 두께 3.
  const StoreIconPainter.check(Color color) : this._(_check, color, 3);

  /// 자동으로 만들었다는 반짝임(NStorePage): `M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z`, 두께 2.2.
  const StoreIconPainter.sparkle(Color color) : this._(_sparkle, color, 2.2);

  /// 사진 바꾸기 카메라(NEditProfile): `M4 8h3l2-3h6l2 3h3v11H4z`와 원, 두께 2.
  const StoreIconPainter.camera(Color color) : this._(_camera, color, 2);

  /// 사진 자리의 카메라(N5Page `camera`): `M4 8h3l1.5-2h7L17 8h3v11H4z`와 반지름 3.4의 원, 두께 2.
  /// 고치기 화면의 [camera]와 모양이 조금 다르다.
  const StoreIconPainter.photoCamera(Color color)
    : this._(_photoCamera, color, 2);

  /// 고르기 칸의 아래 화살표.
  const StoreIconPainter.chevronDown(Color color)
    : this._(_chevronDown, color, 2);

  /// 고른 항목 표시(NStoreLink 체크와 같은 모양, 두께 2.4).
  const StoreIconPainter.selected(Color color) : this._(_check, color, 2.4);

  /// 안내 줄 앞의 동그라미 느낌표(NStoreManual): 반지름 9의 원과 `M12 7v6M12 16.5v.5`, 두께 2.
  const StoreIconPainter.info(Color color) : this._(_info, color, 2);

  /// 사진 올리기 버튼의 더하기(NStoreManual): `M12 5v14M5 12h14`, 두께 2.
  const StoreIconPainter.plus(Color color) : this._(_plus, color, 2);

  /// N1 안내 상자의 동그라미 느낌표(N1Search `info`): 반지름 9의 원과 `M12 11v5M12 8h.01`, 두께 2.
  /// NStoreManual의 [info]와 점·막대 위치가 다르다.
  const StoreIconPainter.noteInfo(Color color) : this._(_noteInfo, color, 2);

  /// 결과 줄 앞의 위치 핀(N2Results `pin`): `M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z`와
  /// 반지름 2.4의 원, 두께 2.
  const StoreIconPainter.pin(Color color) : this._(_pin, color, 2);

  /// 돋보기(N2Results `search`): 반지름 6.5의 원과 `M16 16l4.5 4.5`, 두께 2.
  const StoreIconPainter.search(Color color) : this._(_search, color, 2);

  final void Function(Canvas canvas, double k, Paint paint) _draw;
  final Color color;
  final double width;

  static void _check(Canvas canvas, double k, Paint paint) {
    canvas.drawPath(
      Path()
        ..moveTo(5 * k, 12 * k)
        ..relativeLineTo(5 * k, 5 * k)
        ..relativeLineTo(9 * k, -10 * k),
      paint,
    );
  }

  static void _sparkle(Canvas canvas, double k, Paint paint) {
    canvas.drawPath(
      Path()
        ..moveTo(12 * k, 3 * k)
        ..relativeLineTo(2 * k, 5 * k)
        ..relativeLineTo(5 * k, 2 * k)
        ..relativeLineTo(-5 * k, 2 * k)
        ..relativeLineTo(-2 * k, 5 * k)
        ..relativeLineTo(-2 * k, -5 * k)
        ..relativeLineTo(-5 * k, -2 * k)
        ..relativeLineTo(5 * k, -2 * k)
        ..close(),
      paint,
    );
  }

  static void _camera(Canvas canvas, double k, Paint paint) {
    canvas.drawPath(
      Path()
        ..moveTo(4 * k, 8 * k)
        ..relativeLineTo(3 * k, 0)
        ..relativeLineTo(2 * k, -3 * k)
        ..relativeLineTo(6 * k, 0)
        ..relativeLineTo(2 * k, 3 * k)
        ..relativeLineTo(3 * k, 0)
        ..lineTo(23 * k, 19 * k)
        ..lineTo(4 * k, 19 * k)
        ..close(),
      paint,
    );
    canvas.drawCircle(Offset(12 * k, 13 * k), 3.5 * k, paint);
  }

  static void _photoCamera(Canvas canvas, double k, Paint paint) {
    canvas.drawPath(
      Path()
        ..moveTo(4 * k, 8 * k)
        ..relativeLineTo(3 * k, 0)
        ..relativeLineTo(1.5 * k, -2 * k)
        ..relativeLineTo(7 * k, 0)
        ..lineTo(17 * k, 8 * k)
        ..relativeLineTo(3 * k, 0)
        ..relativeLineTo(0, 11 * k)
        ..lineTo(4 * k, 19 * k)
        ..close(),
      paint,
    );
    canvas.drawCircle(Offset(12 * k, 13 * k), 3.4 * k, paint);
  }

  static void _info(Canvas canvas, double k, Paint paint) {
    canvas.drawCircle(Offset(12 * k, 12 * k), 9 * k, paint);
    canvas.drawLine(Offset(12 * k, 7 * k), Offset(12 * k, 13 * k), paint);
    canvas.drawLine(Offset(12 * k, 16.5 * k), Offset(12 * k, 17 * k), paint);
  }

  static void _noteInfo(Canvas canvas, double k, Paint paint) {
    canvas.drawCircle(Offset(12 * k, 12 * k), 9 * k, paint);
    canvas.drawLine(Offset(12 * k, 11 * k), Offset(12 * k, 16 * k), paint);
    // `h.01`은 둥근 끝으로 찍히는 점이다.
    canvas.drawLine(Offset(12 * k, 8 * k), Offset(12.01 * k, 8 * k), paint);
  }

  static void _pin(Canvas canvas, double k, Paint paint) {
    canvas.drawPath(
      Path()
        ..moveTo(12 * k, 21 * k)
        ..cubicTo(12 * k, 21 * k, 5 * k, 14.8 * k, 5 * k, 9.5 * k)
        ..arcToPoint(
          Offset(19 * k, 9.5 * k),
          radius: Radius.circular(7 * k),
          clockwise: true,
        )
        ..cubicTo(19 * k, 14.8 * k, 12 * k, 21 * k, 12 * k, 21 * k)
        ..close(),
      paint,
    );
    canvas.drawCircle(Offset(12 * k, 9.5 * k), 2.4 * k, paint);
  }

  static void _search(Canvas canvas, double k, Paint paint) {
    canvas.drawCircle(Offset(11 * k, 11 * k), 6.5 * k, paint);
    canvas.drawLine(Offset(16 * k, 16 * k), Offset(20.5 * k, 20.5 * k), paint);
  }

  static void _plus(Canvas canvas, double k, Paint paint) {
    canvas.drawLine(Offset(12 * k, 5 * k), Offset(12 * k, 19 * k), paint);
    canvas.drawLine(Offset(5 * k, 12 * k), Offset(19 * k, 12 * k), paint);
  }

  static void _chevronDown(Canvas canvas, double k, Paint paint) {
    canvas.drawPath(
      Path()
        ..moveTo(6 * k, 9 * k)
        ..lineTo(12 * k, 15 * k)
        ..lineTo(18 * k, 9 * k),
      paint,
    );
  }

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    _draw(canvas, k, paint);
  }

  @override
  bool shouldRepaint(StoreIconPainter old) =>
      old.color != color || old.width != width || old._draw != _draw;
}

/// [painter]로 그린 [size] 크기의 아이콘.
class StoreIcon extends StatelessWidget {
  const StoreIcon(this.painter, {super.key, this.size = 14});

  final StoreIconPainter painter;
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: CustomPaint(size: Size.square(size), painter: painter),
  );
}

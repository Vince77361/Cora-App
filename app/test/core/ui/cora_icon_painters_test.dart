import 'dart:ui' as ui;

import 'package:cora/core/ui/cora_icon_painters.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// [painter]를 한 변 [side]인 칸에 그려 픽셀 투명도를 읽는다.
Future<int Function(int x, int y)> _alphaAt(
  CustomPainter painter,
  int side,
) async {
  final recorder = ui.PictureRecorder();
  painter.paint(Canvas(recorder), Size(side.toDouble(), side.toDouble()));
  final image = await recorder.endRecording().toImage(side, side);
  final data = (await image.toByteData())!;
  return (x, y) => data.getUint8((y * side + x) * 4 + 3);
}

void main() {
  group('camera icon', () {
    test('the body path follows the canvas M4 8h3l2-3h6l2 3h3v11H4z', () {
      final path = CoraCameraPainter.bodyPath(24);

      // 위로 솟은 덮개는 y=5, 몸통은 y=8부터 19까지, 오른쪽은 x=20이다.
      expect(path.getBounds(), const Rect.fromLTRB(4, 5, 20, 19));
    });

    test('the right edge goes straight down from x=20', () {
      final path = CoraCameraPainter.bodyPath(24);
      final onRightEdge = <Offset>[];
      for (final metric in path.computeMetrics()) {
        for (var d = 0.0; d <= metric.length; d += 0.25) {
          final p = metric.getTangentForOffset(d)!.position;
          if (p.dy > 8.5 && p.dy < 18.5 && p.dx > 12) onRightEdge.add(p);
        }
      }

      expect(onRightEdge, isNotEmpty);
      // 비스듬한 변(예: 23,19로 내려가는 선)이라면 x가 20을 넘는다.
      for (final p in onRightEdge) {
        expect(p.dx, closeTo(20, 0.001));
      }
    });

    test('the painted pixels stay inside the vertical right edge', () async {
      // 한 칸이 24 x 10 = 240이라 두께 2가 20픽셀이다.
      final alpha = await _alphaAt(
        const CoraCameraPainter(Color(0xFF000000)),
        240,
      );

      // 오른쪽 변(x=200, 두께 190~210)은 그려지고, 그 오른쪽(예전의 비스듬한 변이 지나던 자리)은 비어 있다.
      expect(alpha(200, 170), greaterThan(200));
      expect(alpha(226, 170), 0);
      // 렌즈 원(중심 120,130)도 그려진다.
      expect(alpha(120 + 35, 130), greaterThan(200));
    });
  });

  group('check icon', () {
    test('draws the M5 12l5 5 9-10 stroke', () async {
      final alpha = await _alphaAt(
        const CoraCheckPainter(Color(0xFF000000)),
        240,
      );

      // 꺾이는 점(10,17)과 끝점(19,7)은 그려지고, 왼쪽 위 구석은 비어 있다.
      expect(alpha(100, 170), greaterThan(200));
      expect(alpha(190, 70), greaterThan(200));
      expect(alpha(30, 30), 0);
    });
  });
}

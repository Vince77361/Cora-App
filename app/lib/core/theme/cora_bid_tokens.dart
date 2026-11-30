import 'package:flutter/painting.dart';

/// 빠른 입찰 B4(캔버스 NBidding / DarkNBidding)에서 새로 쓰인 값 가운데 `CoraColors`에 없는 것.
/// 화면 바탕·글자·막대·칩·단추 색은 `CoraColors`의 같은 값을 쓴다(라이트·다크 표는 Task 6 보고서).
abstract final class CoraBidTokens {
  /// 카드 사진 상자: 높이 330, 사진이 뜨기 전 바탕 `#D9DCE6`(캔버스 첫 카드의 `c.bg`, 두 모드 같음).
  static const photoHeight = 330.0;
  static const photoBackdrop = Color(0xFFD9DCE6);

  /// 사진 가운데 기준점: object-position 50% 28%.
  static const photoAlignment = Alignment(0, -0.44);

  /// 사진 아래쪽 덮개 높이. 색은 `CoraSwipeTokens.detailPhotoScrim`(투명 → rgba(23,24,28,0.8))과 같다.
  static const photoScrimHeight = 170.0;

  /// 오른쪽 위 입찰가 원: 지름 86, 안쪽 14, rgba(198,255,61,0.9)에 blur(6px). 두 모드 같음.
  static const badgeSize = 86.0;
  static const badgeInset = 14.0;
  static const badgeFill = Color(0xE6C6FF3D);
  static const badgeBlur = 6.0;

  /// 입찰가 원의 글자: 라이트 `#1F2A00`, 다크 `#E4FFB0`(캔버스 그대로 — 다크는 라임 위 밝은 글자라 대비가 낮다).
  static const badgeTextLight = Color(0xFF1F2A00);
  static const badgeTextDark = Color(0xFFE4FFB0);

  /// 금액 칩 높이 44, 아래 단추 높이 58.
  static const chipHeight = 44.0;
  static const actionHeight = 58.0;
}

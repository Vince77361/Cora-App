import 'dart:ui' show Brightness;

import 'package:flutter/painting.dart';

import 'cora_colors.dart';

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

  // B7 입찰 결과(캔버스 NBidResult / DarkNBidResult). 나머지 색은 `CoraColors` 그대로다(Task 7 보고서의 표).

  /// 예산 상자 바탕: 라이트 `surface`(#F8F9FA), 다크는 화면 바탕(#0F1012)과 같다. 다크에서 상자 모양이
  /// 바탕에 묻히지만 캔버스 그대로다.
  static Color resultBudgetSurface(CoraColors c, Brightness b) =>
      b == Brightness.dark ? c.background : c.surface;

  /// 예산 상자의 쓴 금액(32/900): 라이트 `text`(#17181C), 다크 라임 `accent`(#C6FF3D).
  static Color resultUsed(CoraColors c, Brightness b) =>
      b == Brightness.dark ? c.accent : c.text;

  /// 예산 상자의 글자색(숫자 칸의 수): 라이트 `text`(#17181C), 다크 #FFFFFF(`text`의 #F2F3F5가 아니다).
  static const resultBudgetTextDark = Color(0xFFFFFFFF);
  static Color resultBudgetText(CoraColors c, Brightness b) =>
      b == Brightness.dark ? resultBudgetTextDark : c.text;

  /// 줄 사진: 52 정사각, 모서리 16, 가운데 기준 50% 30%(첫 줄 값). 바탕은 [photoBackdrop].
  static const resultPhotoSize = 52.0;
  static const resultPhotoAlignment = Alignment(0, -0.4);

  /// 줄 오른쪽 알약 높이 40.
  static const resultActionHeight = 40.0;
}

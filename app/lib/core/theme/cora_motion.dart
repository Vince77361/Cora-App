import 'package:flutter/widgets.dart';

/// 움직임 토큰. 전환 길이와 곡선은 작성자의 제안이고, 소유자가 실제 기기에서
/// 모션 갤러리를 보고 고친다(기초 계획 Task 8 Step 5). 값을 바꾸면 테스트도 같이 바꾼다.
abstract final class CoraMotion {
  /// 다음 화면으로 들어가기.
  static const pushDuration = Duration(milliseconds: 320);

  /// 아래에서 올라오는 화면.
  static const sheetDuration = Duration(milliseconds: 380);

  /// 탭 전환, 로그인 전후.
  static const fadeDuration = Duration(milliseconds: 200);

  /// 선택, 켜짐·꺼짐 같은 위젯 상태 변화.
  static const stateDuration = Duration(milliseconds: 200);

  /// 누르는 동안 살짝 줄어드는 반응. 손을 대자마자 보여야 해서 짧다.
  static const pressDuration = Duration(milliseconds: 100);

  /// 빨리 출발해 부드럽게 멈춘다. 되돌아갈 때는 [Curve.flipped]를 써서
  /// 닫힘도 같은 느낌(빨리 출발)으로 움직인다.
  static const Curve standardCurve = Curves.easeOutCubic;

  /// 누르는 동안의 크기. 잉크 번짐 대신 쓴다.
  static const pressedScale = 0.98;

  /// push: 들어오는 화면이 출발하는 위치(화면 너비 비율, 오른쪽).
  static const pushEnterOffset = 0.24;

  /// push: 밑에 깔리는 화면이 왼쪽으로 밀리는 거리(화면 너비 비율).
  static const pushUnderlayOffset = 0.08;

  /// push: 밑에 깔리는 화면을 덮는 `scrim`의 최대 불투명도.
  static const pushUnderlayDim = 0.10;

  /// sheet: 뒤 화면이 줄어드는 크기.
  static const sheetUnderlayScale = 0.96;

  /// sheet: 뒤 화면을 덮는 `scrim`의 최대 불투명도.
  static const sheetUnderlayDim = 0.16;

  /// 카드 넘기기: 놓은 카드가 화면 밖으로 나가는 시간과 곡선. 수치는 소유자 승인 대상이다(4번 계획 Task 8).
  static const swipeFlyDuration = Duration(milliseconds: 280);
  static const Curve swipeFlyCurve = Curves.easeOut;

  /// 카드 넘기기: 기준에 못 미쳐 제자리로 돌아오는 스프링(질량 1, 강성 380, 감쇠 28).
  static const swipeSpring = SpringDescription(
    mass: 1,
    stiffness: 380,
    damping: 28,
  );

  /// 카드 넘기기: 맨 위 카드 뒤에 보이는 다음 카드의 크기. 앞 카드가 나가면 1이 된다.
  static const swipeBehindScale = 0.96;

  /// 릴스 넘기기: 손을 뗀 뒤 다음 칸(또는 제자리)에 닿는 시간과 곡선. 모션 갤러리의 릴스 견본에서 소유자가 확인한다
  /// (포트폴리오·릴스 계획 Task 7 Step 5, R20: 값은 작성자의 제안이다).
  static const reelSettleDuration = Duration(milliseconds: 280);
  static const Curve reelSettleCurve = Curves.easeOutCubic;

  /// 릴스 넘기기: 이만큼(화면 높이 비율) 끌고 놓으면 다음 칸으로 간다. 모자라면 제자리로 돌아간다.
  static const reelAdvanceFraction = 0.2;

  /// 릴스 넘기기: 놓을 때 이 속도(논리 픽셀/초)를 넘으면 끈 거리와 상관없이 그 방향의 칸으로 간다.
  static const reelFlingVelocity = 700.0;

  /// 기기에서 '동작 줄이기'를 켰는지.
  static bool reduceMotion(BuildContext context) =>
      MediaQuery.maybeDisableAnimationsOf(context) ?? false;

  /// 동작 줄이기를 켰으면 움직임 없이 바로 바뀌도록 0을 돌려준다.
  static Duration resolve(BuildContext context, Duration duration) =>
      reduceMotion(context) ? Duration.zero : duration;
}

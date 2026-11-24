import 'package:flutter/painting.dart';

/// 15 회고와 D5 보관함의 값 중 라이트·다크가 같은 것(Retro, DarkRetro, NKeepList, DarkNKeepList). 모드마다 다른
/// 색은 `CoraColors`에 있다.
abstract final class CoraRetroTokens {
  /// 15 상대 사진 위 `잘 맞은 점` 동그라미의 바탕 `rgba(198,255,61,0.92)`. 그 위 글자는 라이트 #1F2A00, 다크 #E4FFB0
  /// (`onSoftAction`)이다.
  static const goodBadge = Color(0xEBC6FF3D);

  /// 15 상대 사진이 뜨기 전·없을 때 사진 칸의 바탕(캔버스 `#2E5B43`).
  static const coverFallback = Color(0xFF2E5B43);

  /// D5 줄의 상대 사진이 없을 때 이름 첫 글자를 얹는 동그라미의 바탕. 캔버스의 두 줄(`결 리빙` #E7DDEE, `오늘의 잔`
  /// #F6E7C8)이 쓴 색을 이름에 따라 돌려 쓴다.
  static const initialTints = [Color(0xFFE7DDEE), Color(0xFFF6E7C8)];
}

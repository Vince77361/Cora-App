import 'package:flutter/painting.dart';

/// 13 기획 가이드의 장면 카드 중 라이트·다크가 같은 값(Guide, DarkGuide). 모드마다 다른 색은 `CoraColors`에 있다.
abstract final class CoraProductionTokens {
  /// 첫 번째 장면 카드 바탕과 그 위의 동그라미(캔버스 `#EDE6DA`, `#D8EEF2`).
  static const sceneWarm = Color(0xFFEDE6DA);
  static const sceneWarmShape = Color(0xFFD8EEF2);

  /// 두 번째 장면 카드 바탕과 그 위의 사람 모양(캔버스 `#E3E4EA`, `#8C93A8`).
  static const sceneCool = Color(0xFFE3E4EA);
  static const sceneCoolShape = Color(0xFF8C93A8);

  /// 밝은 카드 바탕(위 둘) 위의 글자색. 다크 캔버스는 이 카드에도 밝은 글자(`#F2F3F5`, `#A0A4AD`)를 얹어 읽을
  /// 수 없으므로, 라이트 캔버스의 글자색(`#17181C`, `#5C6068`)을 두 모드에서 함께 쓴다.
  static const onSceneName = Color(0xFF17181C);
  static const onSceneNumber = Color(0xFF5C6068);
}

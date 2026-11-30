import 'package:flutter/foundation.dart';

/// 11/23 회의의 협업 면책(R26)·예약 안내(R28)를 시연 화면(F2, 12, A8, D2, A7, A3)이 같은 값으로 보이도록 모은 것.
/// 설계: `docs/superpowers/specs/2026-11-25-meeting-1123-collab-rules-design.md` 7장.
abstract final class DemoCollabRules {
  /// 협업 면책 한 줄. 실제 앱은 서버 `GET /config`의 `notices.collaborationDisclaimer`를 받아 쓰는데, 시연에는 서버가
  /// 없어 서버 기본값(`api/src/core/common/collaboration-policy.ts`, 설정 `COLLAB_DISCLAIMER_TEXT`가 비었을 때의 글)을 그대로 옮겼다.
  static const disclaimer =
      'Cora는 협업을 연결하고 대금을 보관해요. 방문·체험 중 생긴 사고나 손해는 가게와 크리에이터가 직접 해결해야 해요. 자세한 내용은 이용약관을 확인해 주세요.';
}

/// A3에서 사장님이 켜고 끄는 "예약이 필요한 가게예요". 실제 앱은 가게 값(`stores.reservation_required`) 하나를 D2·A7이
/// 함께 읽으므로, 시연도 한 곳에 두어 A3에서 끄면 D2·A7의 예약 안내가 같은 실행 안에서 사라지게 한다.
/// 처음에는 켜 둔다(시연에서 안내 줄이 보이게).
final ValueNotifier<bool> demoReservationRequired = ValueNotifier<bool>(true);

/// 예약 필수를 처음(켜짐)으로 되돌린다. 역할을 고르거나 비울 때 부른다: 앞 역할이 끈 값이 다음 시연으로 새지 않게.
void resetDemoReservation() => demoReservationRequired.value = true;

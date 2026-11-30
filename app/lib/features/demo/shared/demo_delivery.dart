import 'package:flutter/foundation.dart';

import '../../../core/time/kst.dart';

/// 11/23 회의 (가) 묶음의 합의 납품일·납품 확인을 시연 화면(F2, F6, A6, A8, A7, S19, A9)이 같은 날짜로
/// 보이도록 모은 값. 설계: `docs/superpowers/specs/2026-11-25-meeting-1123-collab-rules-design.md` 3장·4.6.
///
/// 시연 속 오퍼는 한그릇 라멘(사장님)이 하루 한 컵(크리에이터)에게 보낸 것 하나다. A7 캔버스가 이 협업을
/// "오퍼 수락 11월 10일", "콘텐츠 올리고 링크 제출 11월 23일까지"로 그리므로 날짜를 거기에 맞춘다.
abstract final class DemoDelivery {
  /// 시연의 "오늘"(한국 날짜). 오퍼를 쓰고 받는 날이라 A6 "오늘 도착"·A7 "오퍼 수락 11월 10일"과 같은 날이다.
  /// F2·F6의 달력 범위(오늘+4일 ~ +60일)가 이 날로 정해진다.
  static final DateTime today = DateTime(2026, 11, 10);

  /// 합의 납품일(한국 날짜). 날짜가 있는 협업의 제출 기한은 그 날 끝이라 A7 캔버스의 "11월 23일까지"와 같다.
  static final DateTime agreedDate = DateTime(2026, 11, 23);

  /// 제출 기한: 합의 납품일의 한국 시간 23:59:59.999(설계 3.1).
  static final DateTime submitDueAt = DateTime.utc(
    2026,
    11,
    23,
    14,
    59,
    59,
    999,
  );

  /// 크리에이터가 링크를 낸 시각(11월 20일 15시, 한국 시간).
  static final DateTime submittedAt = DateTime.utc(2026, 11, 20, 6);

  /// 사장님 확인 기한: 제출 + 48시간(설계 4.2). `11월 22일 15시`.
  static final DateTime confirmDueAt = submittedAt.add(
    const Duration(hours: 48),
  );

  /// 사장님 쪽에서 본 크리에이터 이름.
  static const String creatorName = '하루 한 컵';

  /// 올라온 게시물 링크. F4 조회 자료 화면의 게시물 칸과 같은 자리 표시다(시연이라 열지 않는다).
  static const String postUrl = 'instagram.com/p/[게시 링크]';

  /// A9의 알림 줄. 서버 `DELIVERY_CONFIRM_REQUESTED` 알림 문구를 그대로 옮겼다
  /// (`api/src/core/notifications/notification-catalog.ts`의 `…님이 콘텐츠를 올렸어요. {시각}까지 확인해 주세요.`).
  /// 시각은 서버와 같은 두 자리 시 모양(`kstMonthDayHour`)이다.
  static String confirmRequestedNotice() =>
      '$creatorName님이 콘텐츠를 올렸어요. ${kstMonthDayHour(confirmDueAt)}까지 확인해 주세요.';
}

/// F6에서 고른 날짜가 F2(크리에이터가 보내기 전 검토)로 이어지게, 실제 앱의 제안 초안처럼 한 곳에 둔다.
/// null이면 `결제 후 14일 안`이다. 처음에는 합의 납품일이다(시연 이야기의 날짜가 처음부터 보이게).
final ValueNotifier<DateTime?> demoDeliveryDate = ValueNotifier<DateTime?>(
  DemoDelivery.agreedDate,
);

/// 고른 납품일을 처음(합의 납품일)으로 되돌린다. 역할을 고르거나 비울 때 부른다: 크리에이터로 고른 날짜가
/// 다음 역할(사장님)의 F2·A6·A8로 새지 않게.
void resetDemoDelivery() => demoDeliveryDate.value = DemoDelivery.agreedDate;

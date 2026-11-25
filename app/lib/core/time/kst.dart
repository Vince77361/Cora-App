/// 한국 표준시(UTC+9, 서머타임 없음). 날짜 표시는 휴대폰의 시간대가 아니라 이 시간으로 센다
/// (지급일 수요일 10:00 KST가 해외 기기에서 화요일로 보이지 않게).
const _kstOffset = Duration(hours: 9);

/// [at]을 한국 시간으로 옮긴 값. 반환값은 UTC 표시지만 연·월·일·시 칸이 한국 시계 값이다.
DateTime toKst(DateTime at) => at.toUtc().add(_kstOffset);

/// `11월 18일`(한국 시간 기준).
String kstMonthDay(DateTime at) {
  final kst = toKst(at);
  return '${kst.month}월 ${kst.day}일';
}

/// `12월 3일 09시`(한국 시간 기준, 시는 두 자리). 서버가 보내는 납품 확인 알림("…까지 확인해 주세요")과
/// 같은 모양이라 알림과 화면의 시각이 글자까지 같다.
String kstMonthDayHour(DateTime at) {
  final kst = toKst(at);
  final hour = kst.hour.toString().padLeft(2, '0');
  return '${kst.month}월 ${kst.day}일 $hour시';
}

/// [at]의 한국 날짜(시각 없이 연·월·일만, 기기 시간대 값). 날짜끼리 비교하거나 달력에 넘기려고 쓴다.
DateTime kstDate(DateTime at) {
  final kst = toKst(at);
  return DateTime(kst.year, kst.month, kst.day);
}

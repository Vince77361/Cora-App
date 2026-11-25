import 'package:cora/core/time/kst.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('moves an instant to Korea wall time', () {
    final kst = toKst(DateTime.utc(2026, 11, 17, 16, 30));

    expect(
      (kst.year, kst.month, kst.day, kst.hour, kst.minute),
      (2026, 11, 18, 1, 30),
    );
  });

  test('formats month and day the same whichever zone the value carries', () {
    expect(kstMonthDay(DateTime.utc(2026, 11, 18, 1)), '11월 18일');
    expect(kstMonthDay(DateTime.utc(2026, 12, 31, 15)), '1월 1일');
    expect(kstMonthDay(DateTime.parse('2026-11-18T10:00:00+09:00')), '11월 18일');
  });

  test('formats month, day and a two digit hour in Korea time', () {
    // 서버 알림("12월 3일 09시")과 같은 두 자리 시.
    expect(kstMonthDayHour(DateTime.utc(2026, 12, 3)), '12월 3일 09시');
    expect(kstMonthDayHour(DateTime.utc(2026, 12, 3, 14)), '12월 3일 23시');
    expect(kstMonthDayHour(DateTime.utc(2026, 12, 3, 15)), '12월 4일 00시');
  });
}

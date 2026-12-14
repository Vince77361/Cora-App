import '../count_unit.dart';

/// 정수를 세 자리마다 쉼표로 끊는다(`1,234,567`). 음수는 앞에 `-`를 붙인다.
String withCommas(int n) {
  final digits = n.abs().toString();
  final out = StringBuffer(n < 0 ? '-' : '');
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) out.write(',');
    out.write(digits[i]);
  }
  return out.toString();
}

/// 센 횟수. 조회수는 `12,500회`, 클릭(블로그 추적 링크)은 `1,234회 클릭`.
String countLabel(int count, CountUnit unit) => switch (unit) {
  CountUnit.view => '${withCommas(count)}회',
  CountUnit.click => '${withCommas(count)}회 클릭',
};

/// 유튜브 정책에 따라 정산 확정 30일 뒤 숫자를 지웠을 때, 숫자 자리에 쓰는 말. 금액은 그대로다.
const viewsPurgedLabel = '보관 기간이 지나 숫자를 지웠어요';

/// 시작 가능일 글. `11월 16일 이후`.
String afterDateLabel(DateTime date) => '${date.month}월 ${date.day}일 이후';

/// 크리에이터 카드의 한 줄: `{분야} · 팔로워 {n}`. 분야나 팔로워가 없으면 있는 쪽만 보이고 둘 다 없으면 비운다.
/// 사장님 둘러보기 카드와 크리에이터 프로필이 같은 글을 쓰도록 `core`에 둔다(기능끼리 서로의 파일을 가져오지 않는다).
String creatorInfoLine(String? contentFocus, int? followers) {
  final focus = (contentFocus ?? '').trim();
  return [
    if (focus.isNotEmpty) focus,
    if (followers != null) '팔로워 ${withCommas(followers)}',
  ].join(' · ');
}

/// 기한까지 남은 날을 `{n}일`로(남은 시간을 올림), 하루가 안 남았으면(이미 지났어도) `오늘`로 쓴다. 입찰 결과(B7)의
/// `… 안에 답이 와요`와 받은 오퍼의 입찰 표지 `… 안에 답해 주세요`가 같은 셈을 쓰도록 `core`에 둔다(기능끼리 서로의
/// 파일을 가져오지 않는다). 기한이 지났는데 만료 작업이 아직 돌지 않은 때도 `오늘`이다.
String dueDaysLabel(DateTime due, DateTime now) {
  final left = due.difference(now);
  if (left < const Duration(days: 1)) return '오늘';
  final days = (left.inMicroseconds / Duration.microsecondsPerDay).ceil();
  return '$days일';
}

/// 영상 길이를 `분:초`로(`0:30`, `1:00`). 대표 게시물·릴스의 길이 표지가 같은 글을 쓰도록 `core`에 둔다.
String durationLabel(int seconds) {
  final total = seconds < 0 ? 0 : seconds;
  return '${total ~/ 60}:${(total % 60).toString().padLeft(2, '0')}';
}

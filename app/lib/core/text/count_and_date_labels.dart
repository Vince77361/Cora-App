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

/// 앱 버전을 `major.minor.patch` 숫자 세 마디로 읽는다. 서버의 `MIN_APP_VERSION`과 같은 모양만 받는다.
///
/// 빌드 번호(`1.2.0+7`의 `+7`)는 비교하지 않으므로 떼고 읽는다. 그 밖의 모양(`1.2`, `v1.2.0`, `1.2.0-beta`,
/// 빈 값, 너무 긴 숫자)은 읽지 못한 것으로 보고 null을 돌려준다.
List<int>? parseAppVersion(String? value) {
  if (value == null) return null;
  final withoutBuild = value.split('+').first;
  final match = _pattern.firstMatch(withoutBuild);
  if (match == null) return null;
  return [for (var i = 1; i <= 3; i++) int.parse(match.group(i)!)];
}

// 서버가 마디마다 6자리까지만 받는다. 같은 한도로 읽어 정수 범위를 넘는 값은 읽지 못한 것으로 둔다.
final _pattern = RegExp(r'^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$');

/// 지금 앱 버전 [current]가 서버가 지원하는 최소 버전 [minimum]보다 낮은가.
///
/// 두 값 중 하나라도 없거나 읽지 못하면 false다. 잘못된 설정 하나가 모든 사용자를 막지 않게 하려는 것이다
/// (서버는 모양이 틀린 값으로 시작하지 않으므로 여기까지 오는 일은 거의 없다). 숫자로 비교하므로
/// `1.9.0`은 `1.10.0`보다 낮다.
bool isBelowMinimumVersion(String? current, String? minimum) {
  final now = parseAppVersion(current);
  final min = parseAppVersion(minimum);
  if (now == null || min == null) return false;
  for (var i = 0; i < 3; i++) {
    if (now[i] != min[i]) return now[i] < min[i];
  }
  return false;
}

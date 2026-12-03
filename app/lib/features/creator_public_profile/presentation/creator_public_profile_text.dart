/// 사장님이 보는 크리에이터 프로필(B5)의 문구.
abstract final class CreatorPublicProfileText {
  // 기존 화면의 말을 그대로 쓴다(대표 게시물 화면, 저장함 줄).
  static const postsTitle = '대표 게시물';
  static const propose = '제안하기';

  // [제안] 캔버스 밖(2026-11-25 설계)
  static const title = '크리에이터 프로필';
  static const bioTitle = '소개';
  static const bioEmpty = '아직 소개가 없어요.';
  static const blogButton = '블로그 보기';
  static const blogNote = '크리에이터가 직접 적은 블로그 주소예요.';
  static const blogFailed = '블로그를 열지 못했어요.';
  static const blogHint = '새 창이 앱 안에서 열림';
  static const notFound = '볼 수 없는 크리에이터예요.';
  static const loadFailed = '크리에이터 프로필을 불러오지 못했어요';
  static const postHint = '크게 보기';

  /// 지역 줄. 전국이면 `활동 지역 · 전국`, 아니면 `활동 지역 · {시·도} {구·군}`(구·군이 없으면 시·도만).
  static String region({
    required bool nationwide,
    String? sido,
    String? sigungu,
  }) {
    if (nationwide) return '활동 지역 · 전국';
    final place = [
      if ((sido ?? '').trim().isNotEmpty) sido!.trim(),
      if ((sigungu ?? '').trim().isNotEmpty) sigungu!.trim(),
    ].join(' ');
    return place.isEmpty ? '' : '활동 지역 · $place';
  }

  /// 사진의 접근성 이름.
  static String photoLabel(String name) => '$name 프로필 사진';

  /// 게시물의 접근성 이름. 한 줄이 없으면 번호만 읽는다.
  static String postLabel(int number, String? caption) {
    final line = (caption ?? '').trim();
    return line.isEmpty ? '$number번 게시물' : '$number번 게시물, $line';
  }
}

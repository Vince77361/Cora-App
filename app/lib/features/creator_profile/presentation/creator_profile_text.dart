/// 크리에이터 프로필 만들기·고치기(C1)에 새로 생긴 문구. 기존 문구(활동 이름, 활동 지역, `구·군 (선택)`,
/// `시작하기` 등)는 페이지 파일에 그대로 있고 여기서 바꾸지 않는다.
abstract final class CreatorProfileText {
  // [제안] 캔버스 밖(2026-11-25 설계)
  /// 시·도 시트의 맨 윗줄. 고르면 칸에 [nationwideValue]가 보이고 구·군 칸은 사라진다.
  static const nationwideRow = '전국 (지역 상관없음)';
  static const nationwideValue = '전국';
  static const sigunguHint = '예: 성동구';
  static const bioLabel = '소개 (선택)';
  static const blogLabel = '네이버 블로그 (선택)';
  static const blogHint = 'blog.naver.com/ 뒤의 아이디';

  /// 고치기에서 지금 프로필을 읽지 못했을 때의 제목(`다시 시도` 단추는 공용 상태 카드의 것).
  static const loadFailed = '프로필을 불러오지 못했어요.';

  /// 소개 글 칸의 오른쪽 아래 글자 수.
  static String bioCounter(int count) => '$count/100';
}

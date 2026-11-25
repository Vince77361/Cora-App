/// 블로그 가져오기 화면들의 문구.
abstract final class BlogImportText {
  // [제안] 캔버스 밖(2026-11-25 설계 5-2): 블로그 본인 확인(`/creator/blog/verify`, 5-2.8).
  static const verifyTitle = '블로그 본인 확인';
  static const verifyIntro =
      '내 블로그인지 확인할게요. 아래 코드를 블로그 소개글에 붙여 넣고 확인하기를 눌러 주세요.';
  static const openBlog = '블로그 열기';
  static const copy = '복사';
  static const copied = '복사했어요';
  static const step1 = '1. 네이버 블로그 앱 → 내 블로그 → 프로필 편집';
  static const step2 = '2. 소개글 끝에 코드를 붙여 넣고 저장';
  static const step3 = '3. 여기로 돌아와 확인하기';
  static const check = '확인하기';
  static const notFound = '소개글에서 코드를 찾지 못했어요. 저장했는지 확인하고 1~2분 뒤 다시 눌러 주세요.';
  static const verified = '확인됐어요. 이제 소개글에서 코드를 지워도 돼요.';

  /// 블로그 줄에 보이는 주소(앞의 `https://`는 뺀다).
  static String blogAddress(String blogId) => 'blog.naver.com/$blogId';

  /// 스크린 리더가 코드를 한 덩어리로 읽게 띄어 쓴 라벨(`CORA-AB12CD` → `확인 코드 C O R A - A B 1 2 C D`).
  static String codeLabel(String code) => '확인 코드 ${code.split('').join(' ')}';

  // [제안] 캔버스 밖(2026-11-25 설계 5-2.5): RSS 실패 안내. 블로그가 없음·너무 자주는 서버 문구를 그대로 쓰고,
  // 서버가 5xx로 보내는 네이버 쪽 실패는 본문을 보이지 않으므로 같은 말을 앱이 갖는다.
  static const naverUnavailable = '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  static const rateLimited = '잠시 뒤에 다시 불러와 주세요.';

  /// 우리 서버에 닿지 못했을 때. 네이버 탓이 아니므로 기존 F8 상태 카드(`CoraStateView.loadFailed`)의 설명과 같은 말.
  static const connectionUnstable = '연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.';

  /// 프로필에 블로그 아이디가 없을 때(설계 5-2.8). 대표 게시물 화면과 본인 확인 화면이 함께 쓴다.
  static const noBlogId = '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.';

  /// 대표 게시물 화면 맨 아래 링크(`FeaturedPostsText.editProfile`, 계획 1 Task 7)와 같은 말·같은 곳.
  static const editProfile = '프로필 고치기';

  // [제안] 설계에 없는 문구: 확인 코드를 받지 못했을 때(서버에 닿지 못함 등)의 상태 카드 제목.
  static const loadFailed = '확인 코드를 불러오지 못했어요.';

  // [제안] 캔버스 밖(2026-11-25 설계 5-2.8): 블로그에서 가져오기(`/creator/blog/pick`). 카운터·한도 알림·
  // `대표 게시물에 추가`는 인스타 고르기의 기존 문구(`FeaturedPostsText.pickCounter`·`pickLimit`·`pickAdd`)를 쓴다.
  static const pickTitle = '블로그에서 가져오기';
  static const pickIntro = '최근 글 20개의 사진이에요. 대표 게시물로 보여줄 사진만 골라요.';
  static const noPhotos = '사진이 없는 글이에요';
  static const previewUnavailable = '불러오지 못했어요';
  static const rightsCheck = '내가 찍었거나 써도 되는 사진이에요';
  static const importing = '사진을 가져오는 중이에요';
  static const emptyPosts = '불러올 글이 없어요. 블로그에 전체 공개 글이 있는지 확인해 주세요.';

  /// 사진 칸의 스크린 리더 라벨(`{글 제목}의 {k}번째 사진`, 고르면 `, 선택됨, {순서}번째`).
  static String photoLabel(String title, int k, {int? order}) {
    final base = '$title의 $k번째 사진';
    return order == null ? base : '$base, 선택됨, $order번째';
  }
}

/// 확인 카드 한 장의 상태. 서버의 `PENDING`·`LINKED`·`REJECTED`와 같다.
enum PlaceLinkStatus { pending, linked, rejected }

/// "이 가게가 맞나요?" 확인 카드(설계 7.2). 게시글이 가리키는 곳과 내 가게가 같은지 사장님에게 묻는다.
class PlaceLinkCard {
  const PlaceLinkCard({
    required this.id,
    required this.status,
    required this.postUrl,
    required this.storeName,
    this.refName,
    this.refAddress,
  });

  final String id;
  final PlaceLinkStatus status;

  /// 글이 가리키는 장소 이름·주소. 글에 없으면 null(주소는 화면이 `주소 없음`으로 보인다).
  final String? refName;
  final String? refAddress;

  /// 이 줄을 만든 글 주소(`글 보기`). 근거 글이 없으면 빈 문자열.
  final String postUrl;

  /// 내 가게 이름.
  final String storeName;
}

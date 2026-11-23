/// 네이버 지역 검색이 찾아 준 가게 후보 하나(사장님이 이 중에서 자기 가게를 고른다).
class NaverPlace {
  const NaverPlace({
    required this.placeKey,
    required this.name,
    required this.address,
    this.category,
    this.neighborhood,
    this.regionSido,
    this.regionSigungu,
    this.branchLabel,
  });

  /// 같은 가게를 가리키는 키. 가게를 만들 때 그대로 돌려 보낸다(서버가 이 키로 다시 찾아 확인한다).
  final String placeKey;
  final String name;

  /// 표시용 업종(예: `라멘`). 없을 수 있다.
  final String? category;

  /// 도로명 주소(없으면 지번 주소).
  final String address;
  final String? neighborhood;
  final String? regionSido;
  final String? regionSigungu;

  /// 지점 이름(예: `성수점`). 없을 수 있다.
  final String? branchLabel;

  @override
  bool operator ==(Object other) =>
      other is NaverPlace &&
      other.placeKey == placeKey &&
      other.name == name &&
      other.category == category &&
      other.address == address &&
      other.neighborhood == neighborhood &&
      other.regionSido == regionSido &&
      other.regionSigungu == regionSigungu &&
      other.branchLabel == branchLabel;

  @override
  int get hashCode => Object.hash(
    placeKey,
    name,
    category,
    address,
    neighborhood,
    regionSido,
    regionSigungu,
    branchLabel,
  );
}

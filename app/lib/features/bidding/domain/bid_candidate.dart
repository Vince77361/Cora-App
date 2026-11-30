import '../../store_onboarding/domain/my_store.dart' show IndustryCategory;

/// 대표 게시물 1번의 종류. 카드 한 줄에서 `릴스`·`사진`으로 읽는다.
enum BidCoverKind { photo, video }

/// 예상 조회수 범위. [estimated]이면 정산된 조회수가 없어 팔로워 수로 어림한 값이다.
class ExpectedViews {
  const ExpectedViews({
    required this.min,
    required this.max,
    required this.estimated,
  });

  final int min;
  final int max;
  final bool estimated;
}

/// 빠른 입찰(B4)의 카드 한 장.
///
/// 덱은 카드를 `==`로 알아보므로 같은 크리에이터면 같은 카드로 본다(후보를 다시 받아 새 객체가 와도 같다).
class BidCandidate {
  const BidCandidate({
    required this.creatorId,
    required this.displayName,
    required this.coverUrl,
    required this.coverKind,
    this.field,
    this.contentFocus,
    this.followers,
    this.expectedViews,
    this.otherSido,
  });

  final String creatorId;
  final String displayName;

  /// 대표 게시물 1번의 그림 주소.
  final String coverUrl;
  final BidCoverKind coverKind;

  /// 협업 원칙의 받고 싶은 분야 첫째. 없으면 [contentFocus]로 대신한다.
  final IndustryCategory? field;
  final String? contentFocus;

  /// 인스타그램 팔로워 수. 모르면 null.
  final int? followers;

  /// 예상 조회수. 기록도 팔로워도 없으면 null이다.
  final ExpectedViews? expectedViews;

  /// 크리에이터의 시·도가 광고주와 다르면 그 시·도.
  final String? otherSido;

  @override
  bool operator ==(Object other) =>
      other is BidCandidate && other.creatorId == creatorId;

  @override
  int get hashCode => creatorId.hashCode;
}

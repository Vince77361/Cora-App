import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'creator_profile.dart';

/// 내 크리에이터 프로필을 서버와 주고받는 포트.
abstract class CreatorProfileRepository {
  /// 내 프로필. 아직 만들지 않았으면 null. 서버에 닿지 못하면 [CreatorProfileFailure].
  Future<CreatorProfile?> fetchMine();

  /// 프로필을 만들거나 통째로 바꾼다. [photoPath]는 [PhotoUploader]가 돌려준 저장 위치다.
  ///
  /// 카드의 한 줄과 사진은 대표 게시물(1번)이 정하므로 여기서 보내지 않는다(서버도 받아 무시한다). 실패하면
  /// [CreatorProfileFailure].
  ///
  /// 서버는 통째로 바꾼다. [bio]·[naverBlogId]·[photoPath]를 빼면 지금 값이 지워지므로 부르는 쪽이 지금 값을
  /// 항상 넘기고, 비운 칸은 null로 넘긴다. [nationwide]이면 [regionSido]·[regionSigungu]는 null이어야 한다.
  Future<CreatorProfile> save({
    required String displayName,
    bool nationwide = false,
    String? regionSido,
    String? regionSigungu,
    String? contentFocus,
    String? instagramHandle,
    String? photoPath,
    String? bio,
    String? naverBlogId,
  });
}

/// 프로필을 서버와 주고받지 못했다.
///
/// 서버가 입력이 틀렸다며 400으로 보낸 문구(예: 소개에 연락처를 넣었다)만 [message]에 담는다. 화면이 그
/// 문구를 해당 칸 아래에 보인다. 그 밖의 실패는 문구가 없다.
class CreatorProfileFailure implements Exception {
  const CreatorProfileFailure({this.message});

  final String? message;

  // 문구는 소개 글 같은 사용자 입력과 닿을 수 있어 로그에 남지 않게 뺀다.
  @override
  String toString() => 'CreatorProfileFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final creatorProfileRepositoryProvider = Provider<CreatorProfileRepository>(
  (ref) => throw UnimplementedError(
    'creatorProfileRepositoryProvider must be overridden',
  ),
);

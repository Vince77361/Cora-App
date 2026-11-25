import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../creator_profile/domain/creator_profile_repository.dart';

/// 내 활동 지역의 시·도. 가게가 다른 시·도에 있으면 사진 위에 시·도 표지를 붙이는 데 쓴다.
/// 프로필을 읽지 못하면 null이다: 표지를 못 붙일 뿐이라 화면을 막지 않는다.
///
/// 활동 지역을 가리지 않는 크리에이터(전국)도 null이다. 표지는 "내 지역이 아니에요"라는 경고인데,
/// 전국이면 모든 가게가 경고가 되기 때문이다. 서버는 전국이면 시·도를 비워 주지만, 값이 남아 있어도
/// 표지를 만들지 않도록 [CreatorProfile.nationwide]를 먼저 본다.
Future<String?> fetchMySido(Ref ref) async {
  try {
    final profile = await ref
        .read(creatorProfileRepositoryProvider)
        .fetchMine();
    if (profile == null || profile.nationwide) return null;
    return profile.regionSido;
  } catch (_) {
    return null;
  }
}

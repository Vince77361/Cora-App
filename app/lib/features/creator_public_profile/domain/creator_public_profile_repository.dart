import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'creator_public_profile.dart';

/// 사장님이 크리에이터의 공개 프로필을 서버에서 읽는 포트.
abstract class CreatorPublicProfileRepository {
  /// 크리에이터 [creatorId]의 공개 프로필. 볼 수 없는 크리에이터(없음·본인·차단·피하는 업종)는
  /// [CreatorPublicProfileNotFound], 그 밖의 실패는 [CreatorPublicProfileFailure].
  Future<CreatorPublicProfile> fetch(String creatorId);
}

/// 서버가 404로 답했다. 다시 시도해도 같아서 화면이 `다시 시도` 없이 안내만 한다.
class CreatorPublicProfileNotFound implements Exception {
  const CreatorPublicProfileNotFound();

  @override
  String toString() => 'CreatorPublicProfileNotFound';
}

/// 서버와 주고받지 못했다. 서버 응답의 문구는 담지 않는다.
class CreatorPublicProfileFailure implements Exception {
  const CreatorPublicProfileFailure();

  @override
  String toString() => 'CreatorPublicProfileFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final creatorPublicProfileRepositoryProvider =
    Provider<CreatorPublicProfileRepository>(
      (ref) => throw UnimplementedError(
        'creatorPublicProfileRepositoryProvider must be overridden',
      ),
    );

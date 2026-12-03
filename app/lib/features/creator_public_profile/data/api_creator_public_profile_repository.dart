import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../domain/creator_public_profile.dart';
import '../domain/creator_public_profile_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 크리에이터 공개 프로필을 읽는다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiCreatorPublicProfileRepository
    implements CreatorPublicProfileRepository {
  ApiCreatorPublicProfileRepository(api.ApiClient client)
    : _details = api.CardDetailsApi(client);

  final api.CardDetailsApi _details;

  @override
  Future<CreatorPublicProfile> fetch(String creatorId) async {
    try {
      final model = await _details.getCreatorProfile(creatorId);
      if (model == null) throw const CreatorPublicProfileFailure();
      return _fromModel(model);
    } on CreatorPublicProfileFailure {
      rethrow;
    } catch (error) {
      if (ApiError.from(error).isNotFound) {
        throw const CreatorPublicProfileNotFound();
      }
      throw const CreatorPublicProfileFailure();
    }
  }

  static CreatorPublicProfile _fromModel(api.CreatorPublicProfileModel m) =>
      CreatorPublicProfile(
        creatorId: m.creatorId,
        displayName: m.displayName,
        photoUrl: m.photoUrl,
        instagramHandle: m.instagramHandle,
        followers: m.followers,
        contentFocus: m.contentFocus,
        nationwide: m.nationwide,
        regionSido: m.regionSido,
        regionSigungu: m.regionSigungu,
        tags: List.of(m.tags),
        bio: m.bio,
        blogUrl: m.blogUrl,
        posts: [
          for (final p in m.posts)
            ProfilePost(
              id: p.id,
              photoUrl: p.photoUrl,
              caption: p.caption,
              videoUrl: p.videoUrl,
              durationSec: p.durationSec,
            ),
        ],
      );
}

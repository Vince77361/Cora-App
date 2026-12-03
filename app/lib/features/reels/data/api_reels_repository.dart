import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';

import '../../../core/network/api_error.dart';
import '../domain/reel_item.dart';
import '../domain/reels_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 릴스 피드를 읽는다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiReelsRepository implements ReelsRepository {
  ApiReelsRepository(api.ApiClient client) : _feed = api.FeedApi(client);

  final api.FeedApi _feed;

  @override
  Future<ReelsPage> fetch({String? cursor}) async {
    try {
      final model = await _feed.listReels(cursor: cursor);
      if (model == null) throw const ReelsFailure();
      return ReelsPage(
        items: [for (final m in model.items) _item(m)],
        nextCursor: model.nextCursor,
      );
    } on ReelsFailure {
      rethrow;
    } catch (error) {
      _log('목록', error);
      throw const ReelsFailure();
    }
  }

  @override
  Future<void> recordView(String postId) async {
    try {
      await _feed.recordReelView(api.RecordReelViewDto(postId: postId));
    } catch (error) {
      _log('본 기록', error);
      throw const ReelsFailure();
    }
  }

  static ReelItem _item(api.ReelItemModel m) => ReelItem(
    postId: m.postId,
    kind: m.kind == api.FeaturedPostKind.VIDEO
        ? ReelKind.video
        : ReelKind.photo,
    videoUrl: m.videoUrl,
    posterUrl: m.posterUrl,
    durationSec: m.durationSec,
    caption: m.caption,
    creator: ReelCreator(
      creatorId: m.creator.creatorId,
      displayName: m.creator.displayName,
      photoUrl: m.creator.photoUrl,
      followers: m.creator.followers,
    ),
  );

  /// 사용자에게는 보이지 않는다. 종류와 상태 코드만 남긴다(응답 본문과 문구는 남기지 않는다).
  static void _log(String what, Object error) {
    if (!kDebugMode) return;
    final parsed = ApiError.from(error);
    debugPrint(
      '[reels] $what 실패: 종류=${error.runtimeType} 상태=${parsed.status} 코드=${parsed.code}',
    );
  }
}

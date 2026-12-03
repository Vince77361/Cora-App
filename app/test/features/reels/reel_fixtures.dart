import 'package:cora/features/reels/domain/reel_item.dart';
import 'package:cora/features/reels/domain/reels_repository.dart';

/// 영상 릴스 [n]번. 영상 주소는 `https://x/v<n>.mp4`.
ReelItem videoReel(
  int n, {
  String? caption,
  int durationSec = 30,
  String? creatorId,
  int? followers = 2100,
}) => ReelItem(
  postId: 'p$n',
  kind: ReelKind.video,
  videoUrl: 'https://x/v$n.mp4',
  posterUrl: 'https://x/poster$n.jpg',
  durationSec: durationSec,
  caption: caption ?? '한 줄 $n',
  creator: ReelCreator(
    creatorId: creatorId ?? 'c$n',
    displayName: '크리에이터 $n',
    photoUrl: 'https://x/c$n.jpg',
    followers: followers,
  ),
);

/// 사진 릴스 [n]번.
ReelItem photoReel(int n, {String? caption, int? followers = 2100}) => ReelItem(
  postId: 'p$n',
  kind: ReelKind.photo,
  posterUrl: 'https://x/photo$n.jpg',
  caption: caption ?? '한 줄 $n',
  creator: ReelCreator(
    creatorId: 'c$n',
    displayName: '크리에이터 $n',
    photoUrl: 'https://x/c$n.jpg',
    followers: followers,
  ),
);

/// 손으로 쓴 가짜 릴스 저장소. [pages]를 하나씩 소비하고 다 쓰면 마지막 것을 되풀이한다.
class FakeReelsRepository implements ReelsRepository {
  FakeReelsRepository(this.pages);

  /// [ReelsPage]이면 성공, [Exception]이면 던진다.
  final List<Object> pages;
  final cursors = <String?>[];
  final viewed = <String>[];

  /// 설정하면 본 기록이 이것을 던진다.
  Object? recordViewError;

  @override
  Future<ReelsPage> fetch({String? cursor}) async {
    cursors.add(cursor);
    final index = cursors.length - 1;
    final outcome = pages[index < pages.length ? index : pages.length - 1];
    if (outcome is Exception) throw outcome;
    return outcome as ReelsPage;
  }

  @override
  Future<void> recordView(String postId) async {
    viewed.add(postId);
    final error = recordViewError;
    if (error != null) throw error;
  }
}

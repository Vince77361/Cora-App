/// 릴스 한 칸의 종류. 영상 파일이 없는 옛 인스타그램 영상은 서버가 사진으로 내려 준다.
enum ReelKind { video, photo }

/// 릴스 칸 위에 보이는 크리에이터. 이름을 누르면 B5(크리에이터 프로필)로 간다.
class ReelCreator {
  const ReelCreator({
    required this.creatorId,
    required this.displayName,
    this.photoUrl,
    this.followers,
  });

  final String creatorId;

  /// 활동 이름. 실명이 아니라 이것을 보인다.
  final String displayName;
  final String? photoUrl;

  /// 연결된 인스타그램의 팔로워 수. 연결이 없으면 null이다.
  final int? followers;
}

/// 릴스 피드·B5 크게 보기의 한 칸(대표 게시물 하나).
class ReelItem {
  const ReelItem({
    required this.postId,
    required this.kind,
    required this.posterUrl,
    required this.creator,
    this.videoUrl,
    this.durationSec,
    this.caption,
    this.entryKey,
  });

  /// 대표 게시물 id. 본 기록과 신고에 그대로 보낸다.
  final String postId;
  final ReelKind kind;

  /// 사진이거나 영상의 첫 화면 그림 주소. 영상이 준비되기 전에도 이 그림이 먼저 보인다.
  final String posterUrl;
  final ReelCreator creator;

  /// 영상 파일 주소. 사진이면 null이다.
  final String? videoUrl;
  final int? durationSec;

  /// 한 줄 설명. 비어 있을 수 있다.
  final String? caption;

  /// 목록에 나온 한 번(등장)을 가리키는 키. 한 바퀴를 다 보고 처음부터 다시 돌면 같은 게시물이 목록에 또 나오므로
  /// 재생기와 본 기록은 [postId]가 아니라 이 키로 따로 간다. 피드 뷰모델이 `<세대>:<postId>`로 붙이고, 없으면
  /// [postId]다(B5 크게 보기처럼 한 게시물이 한 번만 나오는 곳).
  final String? entryKey;

  String get key => entryKey ?? postId;

  ReelItem withEntryKey(String key) => ReelItem(
    postId: postId,
    kind: kind,
    posterUrl: posterUrl,
    creator: creator,
    videoUrl: videoUrl,
    durationSec: durationSec,
    caption: caption,
    entryKey: key,
  );

  /// 재생할 영상이 있다. 영상 종류여도 주소가 없으면 그림 한 장으로 다룬다.
  bool get isVideo => kind == ReelKind.video && (videoUrl ?? '').isNotEmpty;
}

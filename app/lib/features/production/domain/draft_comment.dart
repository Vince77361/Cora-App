// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import '../../collaboration/domain/collaboration.dart';

/// 댓글이 가리키는 곳의 종류. 영상은 초, 카드뉴스는 몇 번째 장, 블로그는 본문 또는 몇 번째 사진이다.
enum AnchorKind { second, cardImage, blogImage, blogBody }

/// 댓글이 가리키는 곳. [pieceIndex]는 1부터, [position]은 영상이면 초(0부터), 사진이면 장 번호(1부터)이고 본문이면 null이다.
class Anchor {
  const Anchor._(this.pieceIndex, this.kind, this.position);

  const Anchor.second(int pieceIndex, int second)
    : this._(pieceIndex, AnchorKind.second, second);

  const Anchor.cardImage(int pieceIndex, int image)
    : this._(pieceIndex, AnchorKind.cardImage, image);

  const Anchor.blogImage(int pieceIndex, int image)
    : this._(pieceIndex, AnchorKind.blogImage, image);

  const Anchor.blogBody(int pieceIndex)
    : this._(pieceIndex, AnchorKind.blogBody, null);

  final int pieceIndex;
  final AnchorKind kind;
  final int? position;

  @override
  bool operator ==(Object other) =>
      other is Anchor &&
      other.pieceIndex == pieceIndex &&
      other.kind == kind &&
      other.position == position;

  @override
  int get hashCode => Object.hash(pieceIndex, kind, position);
}

/// 보낼 댓글.
class CommentInput {
  const CommentInput({required this.anchor, required this.text});

  final Anchor anchor;
  final String text;
}

/// 판본에 달린 댓글 하나.
class DraftComment {
  const DraftComment({
    required this.id,
    required this.authorName,
    required this.authorRole,
    required this.createdAt,
    required this.mine,
    required this.anchor,
    required this.text,
  });

  final String id;
  final String authorName;
  final CollaborationRole authorRole;
  final DateTime createdAt;
  final bool mine;
  final Anchor anchor;
  final String text;
}

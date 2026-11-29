// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'draft_comment.dart';

/// 편 하나가 담는 것의 종류.
enum DraftPieceKind { video, images, blog }

/// 판본 안의 편 하나. 서명 주소([videoUrl], [images])는 서버가 1시간짜리로 발급하고, 파일을 정리한 판본은 null이다.
class DraftPiece {
  const DraftPiece({
    required this.pieceIndex,
    required this.kind,
    required this.fileCode,
    required this.videoUrl,
    required this.durationSec,
    required this.images,
    required this.bodyText,
  });

  final int pieceIndex;
  final DraftPieceKind kind;

  /// 서버가 붙인 파일 번호(`A12`). `#`은 화면이 붙인다.
  final String fileCode;
  final String? videoUrl;
  final int durationSec;
  final List<String?> images;
  final String? bodyText;

  /// 사진 수. 파일을 정리한 판본도 장 수는 남는다.
  int get imageCount => images.length;
}

/// 광고 표시 확인과 게시 승인 기록.
class DraftApproval {
  const DraftApproval({
    required this.creatorAdConfirmed,
    required this.brandAdConfirmed,
    required this.approvedAt,
    required this.approvedFileCodes,
  });

  final bool creatorAdConfirmed;
  final bool brandAdConfirmed;
  final DateTime? approvedAt;
  final List<String> approvedFileCodes;

  bool get approved => approvedAt != null;
}

/// 제출을 마친 초안 판본 하나(`GET /drafts/:id`).
class DraftVersion {
  const DraftVersion({
    required this.id,
    required this.collaborationId,
    required this.version,
    required this.submittedAt,
    required this.isLatest,
    required this.filesPurged,
    required this.urlsExpireAt,
    required this.pieces,
    required this.comments,
    required this.approval,
    required this.canComment,
    required this.canConfirmAd,
    required this.canApprove,
  });

  final String id;

  /// 이 판본이 속한 협업. 알림은 판본 id만 알려 주므로, 이 값으로 협업 현황을 읽어 판본 고르기·새 버전·수정 허용·링크
  /// 제출을 켠다.
  final String collaborationId;
  final int version;
  final DateTime submittedAt;
  final bool isLatest;

  /// 보관 기간이 지나 파일을 지웠다. 댓글은 남는다.
  final bool filesPurged;

  /// 서명 주소가 만료되는 시각. 파일이 없으면 null.
  final DateTime? urlsExpireAt;
  final List<DraftPiece> pieces;
  final List<DraftComment> comments;
  final DraftApproval approval;
  final bool canComment;
  final bool canConfirmAd;
  final bool canApprove;

  DraftPiece? pieceAt(int pieceIndex) {
    for (final p in pieces) {
      if (p.pieceIndex == pieceIndex) return p;
    }
    return null;
  }

  DraftVersion copyWith({List<DraftComment>? comments}) => DraftVersion(
    id: id,
    collaborationId: collaborationId,
    version: version,
    submittedAt: submittedAt,
    isLatest: isLatest,
    filesPurged: filesPurged,
    urlsExpireAt: urlsExpireAt,
    pieces: pieces,
    comments: comments ?? this.comments,
    approval: approval,
    canComment: canComment,
    canConfirmAd: canConfirmAd,
    canApprove: canApprove,
  );
}

/// 승인을 누른 사이 크리에이터가 새 판본을 올렸다(409 `STALE_VERSION`). 최신 판본을 열 수 있게 번호와 id를 담는다.
class StaleDraftVersion implements Exception {
  const StaleDraftVersion({
    required this.latestVersion,
    required this.latestDraftId,
  });

  final int latestVersion;
  final String latestDraftId;

  @override
  String toString() => 'StaleDraftVersion(latestVersion: $latestVersion)';
}

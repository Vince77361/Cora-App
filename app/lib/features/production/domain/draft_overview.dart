// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

/// 계약한 콘텐츠 형식이 초안으로 올리는 모양. 쇼츠와 릴스는 영상 한 편, 카드뉴스는 사진 여러 장, 블로그는 글과 사진이다.
enum DraftFormat { video, cardNews, blog }

/// 제출을 마친 판본 하나의 요약(판본 고르기와 `게시 승인한 판본` 표시에 쓴다).
class DraftVersionSummary {
  const DraftVersionSummary({
    required this.id,
    required this.version,
    required this.submittedAt,
    required this.approvedAt,
    required this.fileCodes,
  });

  final String id;
  final int version;
  final DateTime submittedAt;

  /// 브랜드가 이 판본의 게시를 승인한 시각. 승인 전이면 null.
  final DateTime? approvedAt;

  /// 편마다 하나씩 붙은 파일 번호(`A12`). `#`은 화면이 붙인다.
  final List<String> fileCodes;
}

/// 크리에이터가 올리다 만 판본(`UPLOADING`). 앱을 껐다 켜도 이어 올릴 수 있게 서버가 알려 준다.
class DraftUploading {
  const DraftUploading({
    required this.draftId,
    required this.version,
    required this.createdAt,
  });

  final String draftId;
  final int version;
  final DateTime createdAt;
}

/// 협업 하나의 초안 현황(`GET /collaborations/:id/drafts`).
class DraftOverview {
  const DraftOverview({
    required this.format,
    required this.pieces,
    required this.maxVersions,
    required this.usedVersions,
    required this.exhausted,
    required this.canUpload,
    required this.canAllowExtra,
    required this.uploading,
    required this.versions,
  });

  final DraftFormat format;

  /// 계약한 편 수. 영상은 편마다 파일 하나, 카드뉴스와 블로그는 편마다 묶음 하나다.
  final int pieces;
  final int maxVersions;
  final int usedVersions;

  /// 합의한 수정 횟수를 다 썼다.
  final bool exhausted;

  /// 크리에이터가 지금 새 판본을 올릴 수 있다.
  final bool canUpload;

  /// 브랜드가 `수정 한 번 더 허용`을 누를 수 있다.
  final bool canAllowExtra;
  final DraftUploading? uploading;

  /// 제출을 마친 판본들. 판본 번호가 작은 것부터다.
  final List<DraftVersionSummary> versions;

  /// 다음에 올릴 판본 번호.
  int get nextVersion => usedVersions + 1;

  DraftVersionSummary? get latest {
    if (versions.isEmpty) return null;
    return versions.reduce((a, b) => a.version >= b.version ? a : b);
  }

  DraftOverview copyWith({
    bool? exhausted,
    bool? canUpload,
    bool? canAllowExtra,
    int? usedVersions,
    int? maxVersions,
    List<DraftVersionSummary>? versions,
    DraftUploading? uploading,
    bool clearUploading = false,
  }) => DraftOverview(
    format: format,
    pieces: pieces,
    maxVersions: maxVersions ?? this.maxVersions,
    usedVersions: usedVersions ?? this.usedVersions,
    exhausted: exhausted ?? this.exhausted,
    canUpload: canUpload ?? this.canUpload,
    canAllowExtra: canAllowExtra ?? this.canAllowExtra,
    uploading: clearUploading ? null : (uploading ?? this.uploading),
    versions: versions ?? this.versions,
  );
}

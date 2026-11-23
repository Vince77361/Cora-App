import '../../collaboration/domain/collaboration.dart';

/// 서버의 `ProductionGuideModel`과 같은 항목(13 기획 가이드). 서버가 만든 값을 그대로 담고 앱은 다시
/// 계산하지 않는다.
class ProductionGuide {
  const ProductionGuide({
    required this.collaborationId,
    required this.role,
    required this.termsVersion,
    required this.title,
    required this.brandDecides,
    required this.creatorDecides,
    required this.scenes,
    required this.canEdit,
    required this.canRequestRevision,
    required this.revisionRequested,
    required this.hasUnsharedChanges,
    required this.draftSavedAt,
    required this.sharedAt,
  });

  final String collaborationId;

  /// 내 쪽. 브랜드(`commissioner`)는 읽기 전용으로 본다.
  final CollaborationRole role;

  /// 합의 버전: 계약에 묶인 조건 판본 번호라 계약 뒤에는 바뀌지 않는다.
  final int termsVersion;

  /// 그 판본의 콘텐츠 제목.
  final String title;

  /// `브랜드가 정해요` 열.
  final List<String> brandDecides;

  /// 크리에이터가 정하는 열(크리에이터에게는 `내가 정해요`, 브랜드에게는 `크리에이터가 정해요`).
  final List<String> creatorDecides;

  /// 장면 흐름 제안. 크리에이터에게는 작업본, 브랜드에게는 검토 요청으로 보낸 사본(요청 전이면 빈 목록).
  final List<String> scenes;

  /// 나만 보는 초안 저장과 검토 요청을 할 수 있다.
  final bool canEdit;

  /// 브랜드가 지금 방향 수정을 요청할 수 있다.
  final bool canRequestRevision;

  /// 브랜드가 방향 수정을 요청한 적이 있다.
  final bool revisionRequested;

  /// 작업본이 브랜드에게 보낸 사본과 다르다. 브랜드에게는 늘 false다.
  final bool hasUnsharedChanges;

  /// 나만 보는 초안을 마지막으로 저장한 시각. 브랜드에게는 늘 null이다.
  final DateTime? draftSavedAt;

  /// 브랜드에 검토 요청한 시각. 요청 전이면 null이다.
  final DateTime? sharedAt;

  bool get isBrand => role == CollaborationRole.commissioner;

  /// 크리에이터에게 방향 수정 요청이 와 있고 아직 다시 검토 요청하지 않았다(그동안만 고칠 수 있다).
  bool get revisionPending => !isBrand && revisionRequested && canEdit;

  ProductionGuide copyWith({
    List<String>? scenes,
    bool? canEdit,
    bool? canRequestRevision,
    bool? revisionRequested,
    bool? hasUnsharedChanges,
    DateTime? draftSavedAt,
    DateTime? sharedAt,
  }) => ProductionGuide(
    collaborationId: collaborationId,
    role: role,
    termsVersion: termsVersion,
    title: title,
    brandDecides: brandDecides,
    creatorDecides: creatorDecides,
    scenes: scenes ?? this.scenes,
    canEdit: canEdit ?? this.canEdit,
    canRequestRevision: canRequestRevision ?? this.canRequestRevision,
    revisionRequested: revisionRequested ?? this.revisionRequested,
    hasUnsharedChanges: hasUnsharedChanges ?? this.hasUnsharedChanges,
    draftSavedAt: draftSavedAt ?? this.draftSavedAt,
    sharedAt: sharedAt ?? this.sharedAt,
  );
}

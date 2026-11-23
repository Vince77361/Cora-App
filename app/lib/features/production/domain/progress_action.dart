import '../../collaboration/domain/collaboration.dart';

/// 07 진행 단계 위쪽 `지금 할 일` 상자에 `CONTRACTED` 뒤로 들어가는 일(설계 3장의 표).
enum ProgressAction {
  /// 크리에이터가 기획 가이드를 정한다(→ 13).
  planGuide,

  /// 브랜드가 기획 가이드를 본다(→ 13).
  viewGuide,

  /// 크리에이터가 초안을 올린다(→ 14).
  uploadDraft,

  /// 올라온 초안을 검토한다(→ 14).
  reviewDraft,

  /// 크리에이터가 게시 링크를 제출한다(→ 3번의 링크 제출).
  submitLink,

  /// 브랜드가 게시 승인한 판본을 본다(→ 14).
  viewApprovedDraft,

  /// 조회 자료와 보상 계산을 확인한다(→ F4).
  checkViews,

  /// 회고를 남긴다(→ 15).
  writeRetro,

  /// 남긴 회고를 고친다(→ 15).
  editRetro,
}

/// 협업 단계와 내 쪽으로 지금 할 일을 정한다. 할 일이 없으면 null이다(상자를 숨긴다).
///
/// - [viewBonus]: 성과 추가(조회수 수당)가 켜진 계약이고 링크를 제출했다(협업의 조회 자료 단계가 있다).
/// - [evidenceReady]: 조회 자료의 계산이 만들어졌다. `PUBLISHED`에서 [viewBonus]와 함께 참일 때만 F4를 연다.
/// - [hasRetro]: 이미 회고를 남겼다(`SETTLED`에서 `회고 고치기`).
///
/// 계약 전 단계와 멈춘 협업은 서버가 준 `nextAction`이나 운영팀 안내가 맡으므로 null이다.
ProgressAction? progressAction(
  CollaborationStage stage,
  CollaborationRole role, {
  required bool viewBonus,
  required bool evidenceReady,
  bool hasRetro = false,
}) {
  final creator = role == CollaborationRole.creator;
  return switch (stage) {
    CollaborationStage.contracted =>
      creator ? ProgressAction.planGuide : ProgressAction.viewGuide,
    CollaborationStage.guided =>
      creator ? ProgressAction.uploadDraft : ProgressAction.viewGuide,
    CollaborationStage.reviewing => ProgressAction.reviewDraft,
    CollaborationStage.approved =>
      creator ? ProgressAction.submitLink : ProgressAction.viewApprovedDraft,
    CollaborationStage.published =>
      viewBonus && evidenceReady ? ProgressAction.checkViews : null,
    CollaborationStage.settled =>
      hasRetro ? ProgressAction.editRetro : ProgressAction.writeRetro,
    _ => null,
  };
}

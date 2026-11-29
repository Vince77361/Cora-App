// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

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

/// 07에서 눌러 가는 곳. 화면 경로는 화면이 정한다(`AppRoutes`).
enum ProgressTarget {
  /// 기획 가이드(13).
  guide,

  /// 초안 검토(14).
  drafts,

  /// 게시 링크 제출(3번).
  submitLink,

  /// 조회 자료와 보상 계산 확인(F4).
  viewReport,

  /// 나만 보는 회고(15).
  retrospective,
}

/// `지금 할 일` 상자의 [action]이 가는 곳.
ProgressTarget targetOfAction(ProgressAction action) => switch (action) {
  ProgressAction.planGuide || ProgressAction.viewGuide => ProgressTarget.guide,
  ProgressAction.uploadDraft ||
  ProgressAction.reviewDraft ||
  ProgressAction.viewApprovedDraft => ProgressTarget.drafts,
  ProgressAction.submitLink => ProgressTarget.submitLink,
  ProgressAction.checkViews => ProgressTarget.viewReport,
  ProgressAction.writeRetro ||
  ProgressAction.editRetro => ProgressTarget.retrospective,
};

/// 진행 단계 [step](1~6) 줄을 눌렀을 때 가는 곳. 가는 곳이 없으면 null이다.
///
/// 4단계 줄은 계약이 체결된 뒤 기획 가이드를, 5단계 줄은 기획 가이드를 브랜드에 보낸 뒤 초안 검토를 연다. 6단계 줄은
/// 크리에이터가 게시 승인을 받은 뒤(`APPROVED`)에만 링크 제출을 연다(조회 자료는 그 아래 줄이 연다).
ProgressTarget? stepTarget(
  CollaborationStage stage,
  CollaborationRole role,
  int step,
) {
  final concluded = switch (stage) {
    CollaborationStage.contracted ||
    CollaborationStage.guided ||
    CollaborationStage.reviewing ||
    CollaborationStage.approved ||
    CollaborationStage.published ||
    CollaborationStage.settled => true,
    _ => false,
  };
  if (!concluded) return null;
  return switch (step) {
    4 => ProgressTarget.guide,
    5 when stage != CollaborationStage.contracted => ProgressTarget.drafts,
    6
        when stage == CollaborationStage.approved &&
            role == CollaborationRole.creator =>
      ProgressTarget.submitLink,
    _ => null,
  };
}

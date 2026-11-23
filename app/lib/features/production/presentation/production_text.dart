import '../domain/progress_action.dart';

// 13 기획 가이드와 07 `지금 할 일` 상자의 문구. 캔버스 글자와 설계 문서 3장의 표를 그대로 옮겼다.

/// 맨 위 줄: `합의 버전 2 연결 · 출근 전 30초, 오늘의 손목 루틴`. 번호는 계약에 묶인 조건 판본이다.
String guideHeaderLine(int termsVersion, String title) =>
    '합의 버전 $termsVersion 연결 · $title';

/// 07 `지금 할 일` 상자에 들어가는 문구.
String progressActionLabel(ProgressAction action) => switch (action) {
  ProgressAction.planGuide => '기획 방향 정하기',
  ProgressAction.viewGuide => '기획 가이드 보기',
  ProgressAction.uploadDraft => '초안 올리기',
  ProgressAction.reviewDraft => '초안 검토하기',
  ProgressAction.submitLink => '게시 링크 제출하기',
  ProgressAction.viewApprovedDraft => '게시 승인한 판본 보기',
  ProgressAction.checkViews => '조회 자료 확인하기',
  ProgressAction.writeRetro => '회고 남기기',
  ProgressAction.editRetro => '회고 고치기',
};

/// 13 화면의 글자.
abstract final class GuideTexts {
  // 캔버스 13
  static const heading = '기획 가이드';
  static const tagline = '정보는 정확하게,\n표현은 나답게.';
  static const brandColumn = '브랜드가 정해요';
  static const creatorOwnColumn = '내가 정해요';
  static const scenesHeading = '장면 흐름 제안';
  static const saveDraft = '나만 보는 초안 저장';
  static const requestReview = '브랜드에 검토 요청';

  // 설계 2장(캔버스에는 상태가 없다)
  static const creatorColumnForBrand = '크리에이터가 정해요';
  static const draftSaved = '나만 보는 초안으로 저장했어요. 브랜드에게는 아직 보이지 않아요.';
  static const reviewRequested = '브랜드에 검토를 요청했어요.';
  static const reviewLocked = '검토 요청한 방향이에요';
  static const revisionBanner =
      '브랜드가 방향 수정을 요청했어요. 대화에서 의견을 확인하고 다시 검토 요청해 주세요.';
  static const brandWaiting = '크리에이터가 기획 방향을 정리하고 있어요.';
  static const requestRevision = '방향 수정 요청';
  static const revisionConfirm =
      '방향 수정을 요청할까요? 크리에이터가 한 번 다시 검토를 요청할 수 있어요. 의견은 대화로 전해 주세요.';
  static const revisionConfirmYes = '요청하기';
  static const revisionConfirmNo = '취소';
  static const revisionRequested = '방향 수정을 요청했어요.';
  static const loadFailed = '기획 가이드를 불러오지 못했어요';

  // 캔버스 밖(장면을 고치는 데 필요한 조작)
  static const addScene = '장면 더하기';
  static const removeScene = '장면 빼기';
  static const moveEarlier = '앞으로 옮기기';
  static const moveLater = '뒤로 옮기기';

  /// 새로 더한 장면의 처음 이름. 비워 두면 보낼 수 없어 번호를 붙여 준다.
  static String newSceneName(int number) => '장면 $number';
}

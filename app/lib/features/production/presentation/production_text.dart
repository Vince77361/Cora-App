// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import '../../../core/text/josa.dart';
import '../../collaboration/domain/collaboration.dart';
import '../domain/draft_comment.dart';
import '../domain/draft_version.dart';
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

  /// 장면 이름 입력 칸의 보조 기술용 이름(화면에는 안 보임).
  static String sceneNameLabel(int number) => '장면 $number 이름';

  /// 새로 더한 장면의 처음 이름. 비워 두면 보낼 수 없어 번호를 붙여 준다.
  static String newSceneName(int number) => '장면 $number';
}

// ---- 14 초안 검토와 초안 올리기 ----

/// 시각 `0:12`, `1:05`. 영상 댓글의 위치와 재생 시각에 쓴다.
String timecode(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

/// 댓글 입력란의 안내: `0:12 구간에 댓글 남기기`, `2번째 장에 댓글 남기기`, `본문 전체에 댓글 남기기`,
/// `3번째 사진에 댓글 남기기`.
String composerHint(Anchor anchor) => switch (anchor.kind) {
  AnchorKind.second => '${timecode(anchor.position ?? 0)} 구간에 댓글 남기기',
  AnchorKind.cardImage => '${anchor.position}번째 장에 댓글 남기기',
  AnchorKind.blogBody => '본문 전체에 댓글 남기기',
  AnchorKind.blogImage => '${anchor.position}번째 사진에 댓글 남기기',
};

/// 편이 둘 이상일 때 위에 놓는 탭: `1편`.
String pieceTabLabel(int index) => '$index편';

/// 판본 고르기: `v2`.
String versionLabel(int version) => 'v$version';

/// 머리: `영상 v2 · 파일 #A12 검토`, 카드뉴스 `카드뉴스 v2 · …`, 블로그 `글 v2 · …`. [fileCode]에는 `#` 없이 `A12`를 준다.
String reviewTitle(DraftPieceKind kind, int version, String fileCode) {
  final noun = switch (kind) {
    DraftPieceKind.video => '영상',
    DraftPieceKind.images => '카드뉴스',
    DraftPieceKind.blog => '글',
  };
  return '$noun v$version · 파일 #$fileCode 검토';
}

/// 브랜드 주 버튼: `이 판본(v2) 게시 승인`.
String approveLabel(int version) => '이 판본(v$version) 게시 승인';

/// 영상 위 작성자 상자의 윗줄: `0:12 · 모아 스튜디오`.
String commentHeader(DraftComment c) =>
    '${commentPlace(c.anchor)} · ${c.authorName}';

/// 댓글 목록 줄의 왼쪽 위치 글자. 영상은 시각, 그 밖은 몇 번째인지다.
String commentPlace(Anchor anchor) => switch (anchor.kind) {
  AnchorKind.second => timecode(anchor.position ?? 0),
  AnchorKind.cardImage => '${anchor.position}번째 장',
  AnchorKind.blogBody => '본문',
  AnchorKind.blogImage => '${anchor.position}번째 사진',
};

/// 14 화면의 글자.
abstract final class DraftTexts {
  // 설계 14 / 브리프 화면 문구
  static const pastVersionBanner = '지난 초안이에요. 댓글은 최신 초안에만 남길 수 있어요.';
  static const commentTooLong = '300자까지 남길 수 있어요.';
  static const adCheck = '광고 표시를 확인했어요';
  static const approveBlocked = '양쪽 모두 광고 표시를 확인하면 누를 수 있어요.';
  static const waitingApproval = '브랜드의 게시 승인을 기다리고 있어요.';
  static const submitLinkPrompt = '게시하고 링크를 제출해 주세요.';
  static const submitLink = '게시 링크 제출하기';
  static const staleTitle = '이전 판본이라 승인할 수 없어요';
  static const exhausted = '합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.';
  static const allowExtra = '수정 한 번 더 허용';
  static const allowExtraConfirm = '크리에이터가 초안을 한 번 더 올릴 수 있어요. 제작비는 바뀌지 않아요.';
  static const allowExtraYes = '허용하기';
  static const allowExtraNo = '취소';
  static const emptyForCreator = '기획 방향대로 만든 초안을 올려 주세요.';
  static const emptyForBrand = '크리에이터가 초안을 준비하고 있어요.';
  static const uploadDraft = '초안 올리기';
  static const purged = '보관 기간이 지나 초안 파일을 지웠어요. 댓글은 남아 있어요.';
  static const draftLoadFailed = '초안을 불러오지 못했어요';

  // 올리기
  static const uploadHeading = '초안 올리기';
  static const pickVideo = '영상 고르기';
  static const pickPhotos = '사진 고르기 (최대 10장)';
  static const blogBody = '본문';
  static const pickBlogPhotos = '사진 고르기 (선택, 최대 10장)';
  static const videoGuide = '3분, 300MB 이하의 MP4나 MOV 영상을 올려 주세요.';
  static const pausedNotice = '연결이 끊겨 멈췄어요. 다시 연결되면 이어서 올려요.';
  static const resume = '이어 올리기';
  static const videoTooLong = '3분이 넘는 영상은 올릴 수 없어요.';
  static const videoTooBig = '300MB가 넘는 영상은 올릴 수 없어요.';
  static const videoFormat = 'MP4나 MOV 영상만 올릴 수 있어요.';
  static const tooManyPhotos = '사진은 10장까지 올릴 수 있어요.';
  static const leaveConfirm = '올리기를 그만둘까요? 올린 파일은 지워져요.';
  static const leaveYes = '그만두기';
  static const leaveNo = '계속 올리기';

  // 접근성 이름(캔버스의 aria-label과 내가 더한 것)
  static const playLabel = '재생';
  static const pauseLabel = '일시정지';
  static const scrubberLabel = '재생 위치';
  static const versionPickerLabel = '판본 고르기';
  static const sendCommentLabel = '구간 댓글 남기기';

  // 캔버스·설계 밖(내가 만든 문구)
  static const newVersion = '새 버전 올리기';
  static const photoFormat = 'JPG, PNG, HEIC 사진만 올릴 수 있어요.';
  static const photoTooBig = '5MB가 넘는 사진은 올릴 수 없어요.';
  static const videoUnreadable = '영상 길이를 읽지 못했어요. 다른 영상을 골라 주세요.';
  static const uploadFailed = '올리지 못했어요. 다시 시도해 주세요.';
  static const chooseAll = '모두 고른 뒤에 올릴 수 있어요.';
  static const resumeFound = '올리다 만 초안이 있어요. 파일을 다시 골라 올려 주세요.';

  static String adStatus(CollaborationRole other, bool confirmed) {
    final who = other == CollaborationRole.commissioner ? '브랜드' : '크리에이터';
    return confirmed
        ? '$who도 확인했어요'
        : '${josa(who, JosaPair.eunNeun)} 아직 확인 전이에요';
  }

  /// `판본 v2 · 파일 #A12의 게시가 승인됐어요.` 편이 여럿이면 번호를 쉼표로 잇는다.
  static String approved(int version, List<String> fileCodes) =>
      '판본 v$version · 파일 ${fileCodes.map((c) => '#$c').join(', ')}의 게시가 승인됐어요.';

  static String staleDescription(int latestVersion) =>
      '크리에이터가 ${josa('판본 v$latestVersion', JosaPair.eulReul)} 올렸어요. 새 판본을 확인한 뒤 승인해 주세요.';

  static String staleOpen(int latestVersion) => '판본 v$latestVersion 보기';

  static String uploadButton(int version) => '초안 v$version 올리기';
  static String uploadingLabel(int percent) => '올리는 중 $percent%';
  static String uploaded(int version) =>
      '${josa('초안 v$version', JosaPair.eulReul)} 올렸어요. 브랜드에게 알렸어요.';
  static String bodyRemaining(int left) => '남은 글자 ${_thousands(left)}자';

  static String _thousands(int n) => n.toString().replaceAllMapped(
    RegExp(r'(\d)(?=(\d{3})+$)'),
    (m) => '${m[1]},',
  );
}

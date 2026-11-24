import '../../../core/text/count_and_date_labels.dart';
import '../../offer_terms/presentation/offer_terms_text.dart' show won;
import '../../onboarding/domain/user_role.dart';
import '../../retrospective/domain/retro_chip.dart';
import '../domain/keep_entry.dart';

// 보관함(D5)과 회고(15)가 함께 쓰는 문구를 만드는 순수 함수들. 화면 문구는 캔버스 그대로다(NKeepList, Retro).

/// 보관함 제목(`다시 만나고 싶은 …`). 크리에이터는 브랜드를, 브랜드와 사장님은 크리에이터를 다시 만난다.
String keepTitle(UserRole role) => switch (role) {
  UserRole.creator => '다시 만나고 싶은 브랜드',
  UserRole.brand || UserRole.store => '다시 만나고 싶은 크리에이터',
};

/// 줄 이름 아래의 상태 문구. 무산 사유는 줄의 주인에게만 오므로 상대의 사유는 여기 올 수 없다.
String statusLine(KeepEntry entry) {
  if (entry.kind == KeepKind.completed) {
    return entry.hasRetrospective ? '협업 완료, 비공개 회고 저장됨' : '협업 완료';
  }
  return switch (entry.dropReason) {
    KeepDropReason.schedule => '일정이 맞지 않아 무산',
    KeepDropReason.budget => '예산이 맞지 않아 무산',
    KeepDropReason.direction => '방향이 달라 무산',
    KeepDropReason.endedByOther => '협의가 끝나 무산',
    KeepDropReason.cancelledInProgress => '진행 중 취소',
    KeepDropReason.missedDeadline => '기한 안에 올리지 못함',
    KeepDropReason.haltedRefund => '진행 중 중단',
    KeepDropReason.other || null => '기타 사유로 무산',
  };
}

/// 회고 항목의 글자. 사장님은 `브랜드 이해` 대신 `가게 이해`를 쓴다(`storeOwner`).
String retroChipLabel(RetroChip chip, {required bool storeOwner}) =>
    switch (chip) {
      RetroChip.freedom => '촬영 방식의 자유',
      RetroChip.fastFeedback => '빠른 피드백',
      RetroChip.accurateInfo => '정확한 제품 정보',
      RetroChip.paymentPromise => '정산 약속',
      RetroChip.delivery => '배송 기간',
      RetroChip.trialPeriod => '제품 사용 기간',
      RetroChip.revisionCount => '수정 횟수',
      RetroChip.creatorResponseSpeed => '소통 속도',
      RetroChip.quality => '콘텐츠 완성도',
      RetroChip.onSchedule => '일정 준수',
      RetroChip.communication => '소통',
      RetroChip.understanding => storeOwner ? '가게 이해' : '브랜드 이해',
      RetroChip.schedule => '일정',
      RetroChip.revisionProcess => '수정 과정',
      RetroChip.commissionerResponseSpeed => '소통 속도',
      RetroChip.terms => '조건',
    };

/// 회고 맨 아래 질문. 상대가 가게면 `이 가게와`, 크리에이터면 `이 크리에이터와`다.
String wantAgainQuestion(CounterpartKind counterpart) => switch (counterpart) {
  CounterpartKind.store => '이 가게와 다시 만날래요?',
  CounterpartKind.brand => '이 브랜드와 다시 만날래요?',
  CounterpartKind.creator => '이 크리에이터와 다시 만날래요?',
};

/// 줄 아래 다음 걸음 버튼의 글자.
String nextActionLabel(NextAction action) => switch (action.kind) {
  NextActionKind.sendOffer => '오퍼 보내기',
  NextActionKind.likeCreator || NextActionKind.likeCampaign => '관심 보내기',
  NextActionKind.applyStore => '지원하기',
};

/// 줄의 `가능한 날` 값. 없으면 `아직 없어요`.
String availableFromLabel(DateTime? date) =>
    date == null ? KeepTexts.noValue : afterDateLabel(date);

/// 줄의 `희망 제작비` 값. 없으면 `아직 없어요`. 만 원 단위는 `40만 원`, 아니면 `11,000원`.
String hopeFeeLabel(int? fee) => fee == null ? KeepTexts.noValue : won(fee);

/// 보관함 화면의 문구.
abstract final class KeepTexts {
  static const heading = '보관함';
  static const description = '일정이나 예산 때문에 무산된 상대도 여기에 남아요.';
  static const tabsLabel = '보관 분류';
  static const tabAll = '전체';
  static const tabCompleted = '완료한 협업';
  static const tabDropped = '무산된 상대';
  static const availableLabel = '가능한 날';
  static const feeLabel = '희망 제작비';
  static const noValue = '아직 없어요';
  static const makeGreeting = '재협업 메시지 만들기';
  static const viewContract = '계약 보기';

  /// 캔버스 밖.
  static const closedConversation = '대화가 종료된 상대예요.';
  static const greetingRateLimited = '오늘은 더 만들 수 없어요.';
  static const greetingFailed = '메시지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  static const emptyTitle = '아직 보관한 상대가 없어요. 협업이 끝나면 여기에 모여요.';
  static const loadFailed = '보관함을 불러오지 못했어요';
  static const likeSent = '관심을 보냈어요. 상대도 고르면 알려드려요.';
  static const applied = '지원했어요. 사장님이 고르면 오퍼가 도착해요.';
  static const nextActionFailed = '처리하지 못했어요. 다시 시도해 주세요.';
  static const editFailed = '저장하지 못했어요. 다시 시도해 주세요.';

  /// 편집 시트(캔버스 밖).
  static const editTitle = '보관함 줄 고치기';
  static const editAvailable = '가능한 날';
  static const editFee = '희망 제작비';
  static const editFeeField = '희망 제작비 (원)';
  static const editSave = '저장';
  static const editClear = '비우기';
  static const pickDate = '날짜 고르기';
  static const feeRangeMessage = '희망 제작비는 1만 원 단위로, 1만 원부터 1,000만 원까지 적어 주세요.';
  static const dateTooEarly = '오늘 이후의 날짜를 골라 주세요.';

  /// 대화방 입력란 채우기 확인(Task 12의 `prefillDraft`).
  static const replaceDraftTitle = '입력 중인 글을 바꿀까요?';
  static const replaceDraft = '바꾸기';
  static const cancel = '취소';

  /// 프로필 메뉴(캔버스 밖).
  static const profileTitle = '프로필';
  static const profileKeepRow = '보관함';
  static const profileFeaturedRow = '대표 게시물';
  static const profileRoleRow = '역할 다시 고르기';
  static const profileSignOutRow = '로그아웃';
}

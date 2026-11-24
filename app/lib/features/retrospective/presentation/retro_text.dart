/// 회고(15) 화면의 문구(캔버스 Retro / DarkRetro). 항목 이름과 질문은 `keep_text.dart`가 만든다.
abstract final class RetroTexts {
  static const privateNote = '상대에게 보이지 않는 회고';
  static const published = '게시 완료';
  static const goodHeading = '잘 맞았던 점';
  static const changeHeading = '다음엔 바꾸고 싶은 점';
  static const goodBadge = '잘 맞은 점';
  static const availableLabel = '다음에 가능한 날';
  static const feeLabel = '다음 희망 제작비';
  static const justThisOnce = '이번만 할래요';
  static const newProposal = '새 제안 만들기';
  static const footnote = '회고는 나만 봐요. 새 제안은 지난 합의를 고치지 않고 새로 만들어요.';
  static const saved = '회고를 저장했어요.';
  static const keepLikeHint = '브랜드에게는 보관함에서 관심을 보내 다시 시작할 수 있어요.';
  static const cannotProposeNow = '지금은 새 제안을 보낼 수 없어요. 보관함에 남겨 둘게요.';

  /// 협업 화면에서 회고를 여는 버튼. 이미 남겼으면 `회고 고치기`다.
  static const write = '회고 남기기';
  static const edit = '회고 고치기';
  static String openLabel({required bool hasMine}) => hasMine ? edit : write;

  /// 캔버스 밖.
  static const close = '닫기';
  static const loadFailed = '회고를 불러오지 못했어요';
  static const noValue = '아직 없어요';
  static const dateSheetTitle = '다음에 가능한 날';
  static const feeSheetTitle = '다음 희망 제작비';

  /// `3개`처럼 고른 `잘 맞았던 점`의 수(캔버스는 `{n}개`).
  static String goodCount(int n) => '$n개';

  /// 날짜 카드의 값. 캔버스는 `12월 1일부터`다.
  static String fromDate(DateTime date) => '${date.month}월 ${date.day}일부터';
}

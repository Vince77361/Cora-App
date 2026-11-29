/// 크리에이터 03(관심)의 문구. 머리와 탭은 캔버스 Likes 글자 그대로다. 빈 상태 문구는 캔버스 밖이라 광고주 통합 1
/// 계획(Task 5, M18)의 문구를 쓴다.
abstract final class InterestsTexts {
  // 03 머리와 탭(캔버스 Likes)
  static const title = '저장함';
  static const creatorPill = '크리에이터 관점';
  static const creatorDescription = '저장은 나만 보고, 하트는 상대에게 전해져요.';
  static const tabListLabel = '후보 분류';
  static String tabSaved(int n) => '저장 $n';
  static String tabSent(int n) => '보낸 관심 $n';
  static String tabProposals(int n) => '보낸 제안 $n';

  // 줄의 단추(제안함 F3과 같은 글자). 지원한 가게는 사장님의 오퍼를 기다리는 줄이라 `대기`다.
  static const respond = '응답하기';
  static const waitingButton = '대기';

  // 탭이 비었을 때(F8 공용 위젯, 캔버스 밖, 광고주 통합 1 계획 Task 5).
  static const emptySavedTitle = '아직 저장한 가게가 없어요.';
  static const emptySavedBody = '가게 카드는 지원하거나 넘길 수 있어요.';
  static const emptySentTitle = '아직 지원한 가게가 없어요.';
  static const emptySentBody = '마음에 드는 가게에 지원해 보세요.';
  static const emptyProposalsTitle = '아직 보낸 제안이 없어요.';
  static const emptyProposalsBody = '내 방식으로 가게에 제안해 보세요.';

  // 캔버스와 계획에 없는 문구: 불러오기 실패.
  static const loadFailedTitle = '관심 목록을 불러오지 못했어요';
}

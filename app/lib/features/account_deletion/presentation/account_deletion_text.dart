/// 회원 탈퇴 확인 화면의 문구. 캔버스에 없는 화면이라 모두 `[제안]`이다(소유자 확인 전).
/// 보관 항목과 기간은 법정 보관 기간 확인(2026-11-11 계획 Task 25 Step 0) 뒤에 소유자가 정한다.
abstract final class AccountDeletionText {
  static const title = '회원 탈퇴';
  static const heading = '정말 탈퇴하시겠어요?';
  static const removed = '프로필과 사진, 받은 알림이 지워지고 다시 로그인할 수 없어요.';
  static const kept =
      '협업과 결제·정산 기록, 대화는 상대가 볼 수 있고 법에서 정한 기간 동안 보관돼요. 이때 내 이름은 탈퇴한 사용자로 보여요.';
  static const confirm = '탈퇴하기';
  static const cancel = '취소';

  /// 서버가 문구를 주지 않은 실패(연결 끊김 등)에 쓴다.
  static const failed = '탈퇴하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
}

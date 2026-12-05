/// 로그인·휴대폰 인증 화면이 캔버스에 없는 상태에서 보여 주는 문구.
abstract final class AuthMessages {
  /// 인증번호가 틀렸을 때. E2의 남은 시간 줄 자리에 잠깐 보인다.
  static const wrongCode = '인증번호가 맞지 않아요.';

  /// 네트워크 등 그 밖의 실패. E1은 약관 줄 자리에, E2는 남은 시간 줄 자리에 보인다.
  static const tryLater = '잠시 후 다시 시도해 주세요.';

  /// 번호 바꾸기에서 지금 쓰는 번호를 그대로 넣었을 때. 캔버스에 없는 안내다 [제안].
  static const samePhone = '지금 쓰는 번호예요.';

  /// 인증번호를 보낸 지 3분이 지났을 때. 캔버스에 없는 안내다 [제안, 소유자 확인 전]. 다시 보내기 전까지 남는다.
  static const expired = '인증번호가 만료됐어요. 다시 보내 주세요.';

  /// 실패 안내를 보여 주는 시간. 지나면 원래 문구(E1은 약관, E2는 남은 시간)로 돌아간다.
  static const noticeDuration = Duration(seconds: 3);
}

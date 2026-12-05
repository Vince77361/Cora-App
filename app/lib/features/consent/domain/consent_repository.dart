import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 동의를 기록한 경로(서버 `via`).
enum ConsentVia {
  /// E1의 "계속하면 … 동의하게 돼요" 안내를 첫 동의로 보고 화면 없이 기록한다(A안).
  signInNotice,

  /// 약관 버전이 바뀌어 동의 화면에서 직접 체크했다.
  consentScreen,
}

/// 약관·개인정보 동의를 서버에 기록하는 포트.
abstract class ConsentRepository {
  /// [termsVersion]·[privacyVersion]은 앱이 읽은 서버 설정의 현재 버전이다. 서버의 현재 버전과 다르면
  /// [ConsentVersionMismatch]를 던진다. [ageOver14]가 true이면 만 14세 이상 확인도 함께 기록한다.
  Future<void> record({
    required String termsVersion,
    required String privacyVersion,
    required bool ageOver14,
    required ConsentVia via,
  });
}

/// 서버가 보낸 버전이 현재와 다르다고 했다(409). 앱은 설정을 다시 읽어 한 번 더 보낸다.
class ConsentVersionMismatch implements Exception {
  const ConsentVersionMismatch();

  @override
  String toString() => 'ConsentVersionMismatch';
}

/// 동의를 기록하지 못했다. 서버 응답의 문구는 담지 않는다.
class ConsentFailure implements Exception {
  const ConsentFailure();

  @override
  String toString() => 'ConsentFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final consentRepositoryProvider = Provider<ConsentRepository>(
  (ref) =>
      throw UnimplementedError('consentRepositoryProvider must be overridden'),
);

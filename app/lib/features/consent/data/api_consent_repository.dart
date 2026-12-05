import 'package:cora_api/api.dart' as api;
import 'package:http/http.dart' show Response;

import '../domain/consent_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 동의를 기록한다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiConsentRepository implements ConsentRepository {
  ApiConsentRepository(api.ApiClient client) : _api = api.ConsentsApi(client);

  final api.ConsentsApi _api;

  @override
  Future<void> record({
    required String termsVersion,
    required String privacyVersion,
    required bool ageOver14,
    required ConsentVia via,
  }) async {
    final Response response;
    try {
      response = await _api.recordConsentsWithHttpInfo(
        api.RecordConsentsDto(
          termsVersion: termsVersion,
          privacyVersion: privacyVersion,
          // 확인하지 않은 값은 보내지 않는다(false를 보내도 서버는 기록하지 않지만, 없는 값이 더 정직하다).
          ageOver14: ageOver14 ? true : null,
          via: _toWire(via),
        ),
      );
    } catch (_) {
      // 연결 실패·시간 초과. 예외 메시지에 주소가 들 수 있어 버린다.
      throw const ConsentFailure();
    }
    // 서버가 버전이 다르다고 하면(409) 앱이 설정을 다시 읽어 한 번 더 보낸다.
    if (response.statusCode == 409) throw const ConsentVersionMismatch();
    if (response.statusCode >= 400) throw const ConsentFailure();
  }

  static api.ConsentVia _toWire(ConsentVia via) => switch (via) {
    ConsentVia.signInNotice => api.ConsentVia.SIGN_IN_NOTICE,
    ConsentVia.consentScreen => api.ConsentVia.CONSENT_SCREEN,
  };
}

import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../domain/instagram_connection.dart';
import '../domain/instagram_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 인스타그램 연동을 읽고 연결한다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiInstagramRepository implements InstagramRepository {
  ApiInstagramRepository(api.ApiClient client)
    : _instagram = api.InstagramApi(client),
      _sns = api.SnsConnectionsApi(client);

  final api.InstagramApi _instagram;

  /// 연결·해제는 플랫폼 공통 길(`/sns/connections/{platform}`)로 한다. 조회만 인스타그램 전용 길이 남는다.
  final api.SnsConnectionsApi _sns;

  static const _platform = 'instagram';

  @override
  Future<InstagramConnection?> fetch() async {
    try {
      final m = await _instagram.getInstagramConnection();
      return m == null ? null : _fromModel(m);
    } catch (error) {
      // 연결된 계정이 없으면 서버가 404로 답한다. 실패가 아니라 "없음"이다.
      if (ApiError.from(error).isNotFound) return null;
      throw _failure(error);
    }
  }

  @override
  Future<InstagramConnectStart> begin() async {
    try {
      final m = await _sns.beginSnsConnect(_platform);
      if (m == null) throw const InstagramFailure();
      // 서버가 state를 승인 주소의 쿼리에 실어 보낸다. 별도 필드가 없어서 거기서 읽는다.
      final state = Uri.tryParse(m.connectUrl)?.queryParameters['state'];
      if (state == null || state.isEmpty) throw const InstagramFailure();
      return InstagramConnectStart(connectUrl: m.connectUrl, state: state);
    } on InstagramFailure {
      rethrow;
    } catch (error) {
      throw _failure(error);
    }
  }

  @override
  Future<InstagramConnection> complete({
    required String code,
    required String state,
  }) async {
    try {
      final m = await _sns.completeSnsConnect(
        _platform,
        api.CompleteSnsConnectDto(code: code, state: state),
      );
      if (m == null) throw const InstagramFailure();
      return InstagramConnection(handle: m.handle);
    } on InstagramFailure {
      rethrow;
    } catch (error) {
      throw _failure(error);
    }
  }

  /// 서버 문구는 4xx일 때만 담는다. 5xx 본문은 화면에 보이지 않는다.
  static InstagramFailure _failure(Object error) {
    final e = ApiError.from(error);
    final status = e.status;
    final message = status != null && status >= 400 && status < 500
        ? e.message
        : null;
    return InstagramFailure(
      message: message,
      // 서버가 개인 계정을 이 문장으로 거절한다(`api/src/matching/instagram/instagram.service.ts`). 같은 409 안에서 가르는 표지다.
      personalAccount:
          status == 409 &&
          (message?.startsWith(_personalAccountPrefix) ?? false),
    );
  }

  static const _personalAccountPrefix = '개인 계정은 연동할 수 없어요.';

  static InstagramConnection _fromModel(api.InstagramConnectionModel m) =>
      InstagramConnection(handle: m.handle, followers: m.followers);
}

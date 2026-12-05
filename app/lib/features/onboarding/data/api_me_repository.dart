import 'dart:convert';

import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' show Response;

import '../../../core/network/api_error.dart';

import '../domain/me.dart';
import '../domain/me_repository.dart';
import '../domain/user_role.dart';

/// 생성된 API 클라이언트(`cora_api`)로 내 정보를 주고받는다. 생성된 타입은 여기서
/// 도메인 타입으로 바꾸고, 이 파일 밖으로 내보내지 않는다.
class ApiMeRepository implements MeRepository {
  ApiMeRepository(api.ApiClient client) : _users = api.UsersApi(client);

  final api.UsersApi _users;

  @override
  Future<Me> fetchMe() => _guard(_users.getMeWithHttpInfo);

  @override
  Future<Me> updateRole(UserRole role) => _guard(
    () =>
        _users.updateMyRoleWithHttpInfo(api.UpdateRoleDto(role: _toWire(role))),
  );

  /// 어떤 실패든 [MeFailure] 하나로 모은다. 서버 오류 본문과 예외 메시지는 버린다.
  Future<Me> _guard(Future<Response> Function() call) async {
    try {
      final response = await call();
      if (response.statusCode >= 400 || response.statusCode == 204) {
        _log(
          api.ApiException(
            response.statusCode,
            utf8.decode(response.bodyBytes),
          ),
        );
        throw const MeFailure();
      }
      final json = jsonDecode(utf8.decode(response.bodyBytes));
      // 본문이 비거나 모양이 다르면 내 정보가 없는 성공은 없으므로 실패로 본다.
      if (json is! Map<String, dynamic>) throw const MeFailure();
      final id = json['id'];
      if (id is! String) throw const MeFailure();
      final consentRequired = json['consentRequired'] == true;
      return Me(
        id: id,
        role: _fromWire(json['role']),
        consentRequired: consentRequired,
        consentReason: consentRequired
            ? _consentReasonFromWire(json['consentReason'])
            : null,
        ageConfirmationRequired: json['ageConfirmationRequired'] == true,
      );
    } on MeFailure {
      rethrow;
    } catch (error) {
      _log(error);
      throw const MeFailure();
    }
  }

  /// 로그인 직후 첫 요청이 왜 실패했는지 알 수 있게 종류와 상태 코드만 남긴다(응답 본문과 문구는
  /// 남기지 않는다). 사용자에게는 어떤 실패든 같은 [MeFailure]다.
  static void _log(Object error) {
    if (!kDebugMode) return;
    final parsed = ApiError.from(error);
    debugPrint(
      '[me] 읽기 실패: 종류=${error.runtimeType} '
      '상태=${parsed.status} 코드=${parsed.code}',
    );
  }

  /// 동의가 필요한데 까닭을 읽지 못하면 화면을 띄우는 쪽으로 본다. 모르는 값을 "첫 로그인"으로 읽으면 사용자 몰래
  /// 동의를 기록하게 되므로, 알 수 없을 때는 사용자가 직접 보고 체크하는 길이 안전하다.
  static ConsentReason _consentReasonFromWire(Object? reason) =>
      reason == 'FIRST' ? ConsentReason.first : ConsentReason.versionChanged;

  static api.UserRole _toWire(UserRole role) => switch (role) {
    UserRole.store => api.UserRole.STORE,
    UserRole.creator => api.UserRole.CREATOR,
  };

  /// 서버의 역할 값을 읽는다. null은 "아직 역할이 없음"이다. 모르는 값은 null로 뭉개지 않고
  /// 실패로 던진다: 생성된 enum은 모르는 값을 null로 바꿔 버려서, 그대로 쓰면 앱이 역할 선택
  /// 화면(A1)으로 보내 서버의 역할을 덮어쓸 수 있다. 그래서 생성 모델 대신 원본 JSON을 읽는다.
  static UserRole? _fromWire(Object? role) => switch (role) {
    null => null,
    'STORE' => UserRole.store,
    // 통합 2 마이그레이션 전에는 서버가 옛 브랜드 계정에 BRAND를 준다. 앱에는 브랜드 역할이 없으므로
    // 역할 없음으로 읽어야 역할 선택 화면(A1)으로 간다. 모르는 값은 아래처럼 여전히 실패다.
    'BRAND' => null,
    'CREATOR' => UserRole.creator,
    _ => throw const MeFailure(),
  };
}

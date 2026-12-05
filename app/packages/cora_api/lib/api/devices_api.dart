//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DevicesApi {
  DevicesApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 푸시 기기 토큰을 등록한다. 같은 토큰이 다른 사용자에게 있으면 지금 사용자로 옮긴다. 로그인 뒤와 토큰이 바뀔 때 부른다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [RegisterDeviceDto] registerDeviceDto (required):
  Future<Response> registerDeviceWithHttpInfo(
    RegisterDeviceDto registerDeviceDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/devices';

    // ignore: prefer_final_locals
    Object? postBody = registerDeviceDto;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>['application/json'];

    return apiClient.invokeAPI(
      path,
      'PUT',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  /// 푸시 기기 토큰을 등록한다. 같은 토큰이 다른 사용자에게 있으면 지금 사용자로 옮긴다. 로그인 뒤와 토큰이 바뀔 때 부른다.
  ///
  /// Parameters:
  ///
  /// * [RegisterDeviceDto] registerDeviceDto (required):
  Future<void> registerDevice(
    RegisterDeviceDto registerDeviceDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await registerDeviceWithHttpInfo(
      registerDeviceDto,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
  }

  /// 내 기기 토큰의 등록을 푼다. 없거나 남의 것이어도 204다. 동의 전에도 열려 있다(동의 없이 로그아웃할 수 있어야 한다).
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] token (required):
  Future<Response> unregisterDeviceWithHttpInfo(
    String token, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/devices/{token}'.replaceAll('{token}', token);

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>[];

    return apiClient.invokeAPI(
      path,
      'DELETE',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  /// 내 기기 토큰의 등록을 푼다. 없거나 남의 것이어도 204다. 동의 전에도 열려 있다(동의 없이 로그아웃할 수 있어야 한다).
  ///
  /// Parameters:
  ///
  /// * [String] token (required):
  Future<void> unregisterDevice(
    String token, {
    Future<void>? abortTrigger,
  }) async {
    final response = await unregisterDeviceWithHttpInfo(
      token,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
  }
}

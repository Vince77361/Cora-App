//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SnsConnectionsApi {
  SnsConnectionsApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  ///
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] platform (required):
  ///   `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
  Future<Response> beginSnsConnectWithHttpInfo(
    String platform, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/sns/connections/{platform}/connect'
        .replaceAll('{platform}', platform);

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>[];

    return apiClient.invokeAPI(
      path,
      'POST',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  ///
  ///
  /// Parameters:
  ///
  /// * [String] platform (required):
  ///   `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
  Future<SnsConnectUrlModel?> beginSnsConnect(
    String platform, {
    Future<void>? abortTrigger,
  }) async {
    final response = await beginSnsConnectWithHttpInfo(
      platform,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
    // When a remote server returns no body with a status of 204, we shall not decode it.
    // At the time of writing this, `dart:convert` will throw an "Unexpected end of input"
    // FormatException when trying to decode an empty string.
    if (response.body.isNotEmpty &&
        response.statusCode != HttpStatus.noContent) {
      return await apiClient.deserializeAsync(
        await _decodeBodyBytes(response),
        'SnsConnectUrlModel',
      ) as SnsConnectUrlModel;
    }
    return null;
  }

  ///
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] platform (required):
  ///   `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
  ///
  /// * [CompleteSnsConnectDto] completeSnsConnectDto (required):
  Future<Response> completeSnsConnectWithHttpInfo(
    String platform,
    CompleteSnsConnectDto completeSnsConnectDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/sns/connections/{platform}/connect/complete'
        .replaceAll('{platform}', platform);

    // ignore: prefer_final_locals
    Object? postBody = completeSnsConnectDto;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>['application/json'];

    return apiClient.invokeAPI(
      path,
      'POST',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  ///
  ///
  /// Parameters:
  ///
  /// * [String] platform (required):
  ///   `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
  ///
  /// * [CompleteSnsConnectDto] completeSnsConnectDto (required):
  Future<SnsConnectionModel?> completeSnsConnect(
    String platform,
    CompleteSnsConnectDto completeSnsConnectDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await completeSnsConnectWithHttpInfo(
      platform,
      completeSnsConnectDto,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
    // When a remote server returns no body with a status of 204, we shall not decode it.
    // At the time of writing this, `dart:convert` will throw an "Unexpected end of input"
    // FormatException when trying to decode an empty string.
    if (response.body.isNotEmpty &&
        response.statusCode != HttpStatus.noContent) {
      return await apiClient.deserializeAsync(
        await _decodeBodyBytes(response),
        'SnsConnectionModel',
      ) as SnsConnectionModel;
    }
    return null;
  }

  ///
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] platform (required):
  ///   `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
  Future<Response> disconnectSnsWithHttpInfo(
    String platform, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/sns/connections/{platform}'.replaceAll('{platform}', platform);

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

  ///
  ///
  /// Parameters:
  ///
  /// * [String] platform (required):
  ///   `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
  Future<void> disconnectSns(
    String platform, {
    Future<void>? abortTrigger,
  }) async {
    final response = await disconnectSnsWithHttpInfo(
      platform,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
  }

  /// 내 인스타그램·틱톡·스레드 연결 목록(해제된 연결은 빠진다)
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> listSnsConnectionsWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/sns/connections';

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>[];

    return apiClient.invokeAPI(
      path,
      'GET',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  /// 내 인스타그램·틱톡·스레드 연결 목록(해제된 연결은 빠진다)
  Future<List<SnsConnectionModel>?> listSnsConnections({
    Future<void>? abortTrigger,
  }) async {
    final response = await listSnsConnectionsWithHttpInfo(
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
    // When a remote server returns no body with a status of 204, we shall not decode it.
    // At the time of writing this, `dart:convert` will throw an "Unexpected end of input"
    // FormatException when trying to decode an empty string.
    if (response.body.isNotEmpty &&
        response.statusCode != HttpStatus.noContent) {
      final responseBody = await _decodeBodyBytes(response);
      return (await apiClient.deserializeAsync(
              responseBody, 'List<SnsConnectionModel>') as List)
          .cast<SnsConnectionModel>()
          .toList(growable: false);
    }
    return null;
  }
}

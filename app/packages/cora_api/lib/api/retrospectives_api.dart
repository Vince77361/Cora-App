//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class RetrospectivesApi {
  RetrospectivesApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 내가 쓴 회고(나만 보는 기록). 아직 쓰지 않았거나, 당사자가 아니거나, 상대의 것만 있으면 404.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> getMyRetrospectiveWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/collaborations/{id}/retrospective'.replaceAll('{id}', id);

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

  /// 내가 쓴 회고(나만 보는 기록). 아직 쓰지 않았거나, 당사자가 아니거나, 상대의 것만 있으면 404.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<RetrospectiveModel?> getMyRetrospective(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await getMyRetrospectiveWithHttpInfo(
      id,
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
        'RetrospectiveModel',
      ) as RetrospectiveModel;
    }
    return null;
  }

  /// 내 회고를 저장하거나 고친다(당사자만, 정산이 끝난 협업만 — 아니면 409). 내 역할의 항목이 아니면 400. 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 응답의 newProposal이 \"새 제안 만들기\"가 열 곳이다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [SaveRetrospectiveDto] saveRetrospectiveDto (required):
  Future<Response> saveMyRetrospectiveWithHttpInfo(
    String id,
    SaveRetrospectiveDto saveRetrospectiveDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/collaborations/{id}/retrospective'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = saveRetrospectiveDto;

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

  /// 내 회고를 저장하거나 고친다(당사자만, 정산이 끝난 협업만 — 아니면 409). 내 역할의 항목이 아니면 400. 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 응답의 newProposal이 \"새 제안 만들기\"가 열 곳이다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [SaveRetrospectiveDto] saveRetrospectiveDto (required):
  Future<RetrospectiveModel?> saveMyRetrospective(
    String id,
    SaveRetrospectiveDto saveRetrospectiveDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await saveMyRetrospectiveWithHttpInfo(
      id,
      saveRetrospectiveDto,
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
        'RetrospectiveModel',
      ) as RetrospectiveModel;
    }
    return null;
  }
}

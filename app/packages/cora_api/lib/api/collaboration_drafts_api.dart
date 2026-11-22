//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CollaborationDraftsApi {
  CollaborationDraftsApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 수정을 한 번 더 허용한다(브랜드만). 검토 중이고 허용한 횟수를 다 썼을 때만이고, 아니면 409. 크리에이터에게 알림이 간다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> allowExtraDraftRevisionWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/collaborations/{id}/drafts/allow-extra'.replaceAll('{id}', id);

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

  /// 수정을 한 번 더 허용한다(브랜드만). 검토 중이고 허용한 횟수를 다 썼을 때만이고, 아니면 409. 크리에이터에게 알림이 간다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<DraftOverviewModel?> allowExtraDraftRevision(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await allowExtraDraftRevisionWithHttpInfo(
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
        'DraftOverviewModel',
      ) as DraftOverviewModel;
    }
    return null;
  }

  /// 새 초안 판본을 만들고 파일마다 이어 올리기 토큰을 발급한다(크리에이터만). 올라가는 중인 판본이 있으면 버리고 새로 시작한다. 기획 방향을 검토 요청하기 전, 승인 뒤, 방향 수정 요청 중, 허용 횟수를 다 쓴 때는 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [CreateDraftVersionDto] createDraftVersionDto (required):
  Future<Response> createDraftVersionWithHttpInfo(
    String id,
    CreateDraftVersionDto createDraftVersionDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/collaborations/{id}/drafts'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = createDraftVersionDto;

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

  /// 새 초안 판본을 만들고 파일마다 이어 올리기 토큰을 발급한다(크리에이터만). 올라가는 중인 판본이 있으면 버리고 새로 시작한다. 기획 방향을 검토 요청하기 전, 승인 뒤, 방향 수정 요청 중, 허용 횟수를 다 쓴 때는 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [CreateDraftVersionDto] createDraftVersionDto (required):
  Future<DraftUploadModel?> createDraftVersion(
    String id,
    CreateDraftVersionDto createDraftVersionDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await createDraftVersionWithHttpInfo(
      id,
      createDraftVersionDto,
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
        'DraftUploadModel',
      ) as DraftUploadModel;
    }
    return null;
  }

  /// 초안 올리기와 판본 목록(당사자만, 브랜드 계약만). 올라가는 중인 판본은 크리에이터에게만 보인다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> getDraftOverviewWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/collaborations/{id}/drafts'.replaceAll('{id}', id);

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

  /// 초안 올리기와 판본 목록(당사자만, 브랜드 계약만). 올라가는 중인 판본은 크리에이터에게만 보인다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<DraftOverviewModel?> getDraftOverview(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await getDraftOverviewWithHttpInfo(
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
        'DraftOverviewModel',
      ) as DraftOverviewModel;
    }
    return null;
  }
}

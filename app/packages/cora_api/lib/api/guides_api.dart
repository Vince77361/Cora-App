//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class GuidesApi {
  GuidesApi([ApiClient? apiClient]) : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 기획 가이드(당사자만, 브랜드 계약만, 계약 체결 뒤). 크리에이터가 처음 읽으면 두 열과 제안 장면 세 개로 만든다. 브랜드는 검토 요청 전이면 장면이 비어 있고 행을 만들지 않는다. 브랜드 응답에는 크리에이터의 작업본이 없다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> getProductionGuideWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/collaborations/{id}/guide'.replaceAll('{id}', id);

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

  /// 기획 가이드(당사자만, 브랜드 계약만, 계약 체결 뒤). 크리에이터가 처음 읽으면 두 열과 제안 장면 세 개로 만든다. 브랜드는 검토 요청 전이면 장면이 비어 있고 행을 만들지 않는다. 브랜드 응답에는 크리에이터의 작업본이 없다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<ProductionGuideModel?> getProductionGuide(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await getProductionGuideWithHttpInfo(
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
        'ProductionGuideModel',
      ) as ProductionGuideModel;
    }
    return null;
  }

  /// 브랜드에 검토 요청(크리에이터만). 사본을 만들고 첫 요청이면 CONTRACTED에서 GUIDED로 올린다. 브랜드에게 알림이 간다. 더 고칠 수 없는 때와 동시에 온 두 번째 요청은 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [GuideScenesDto] guideScenesDto (required):
  Future<Response> requestGuideReviewWithHttpInfo(
    String id,
    GuideScenesDto guideScenesDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/collaborations/{id}/guide/review-request'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = guideScenesDto;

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

  /// 브랜드에 검토 요청(크리에이터만). 사본을 만들고 첫 요청이면 CONTRACTED에서 GUIDED로 올린다. 브랜드에게 알림이 간다. 더 고칠 수 없는 때와 동시에 온 두 번째 요청은 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [GuideScenesDto] guideScenesDto (required):
  Future<ProductionGuideModel?> requestGuideReview(
    String id,
    GuideScenesDto guideScenesDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await requestGuideReviewWithHttpInfo(
      id,
      guideScenesDto,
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
        'ProductionGuideModel',
      ) as ProductionGuideModel;
    }
    return null;
  }

  /// 방향 수정 요청(브랜드만). 수정 범위가 기획안 기준 1회이고 GUIDED이며 제출된 초안이 없고 요청한 적이 없을 때만, 아니면 409. 크리에이터에게 알림이 간다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> requestGuideRevisionWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/collaborations/{id}/guide/revision-request'.replaceAll('{id}', id);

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

  /// 방향 수정 요청(브랜드만). 수정 범위가 기획안 기준 1회이고 GUIDED이며 제출된 초안이 없고 요청한 적이 없을 때만, 아니면 409. 크리에이터에게 알림이 간다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<ProductionGuideModel?> requestGuideRevision(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await requestGuideRevisionWithHttpInfo(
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
        'ProductionGuideModel',
      ) as ProductionGuideModel;
    }
    return null;
  }

  /// 나만 보는 초안 저장(크리에이터만). 작업본과 저장 시각만 바꾸고 단계도 알림도 건드리지 않는다. 횟수 제한이 없다. 더 고칠 수 없는 때는 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [GuideScenesDto] guideScenesDto (required):
  Future<Response> saveProductionGuideDraftWithHttpInfo(
    String id,
    GuideScenesDto guideScenesDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/collaborations/{id}/guide'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = guideScenesDto;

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

  /// 나만 보는 초안 저장(크리에이터만). 작업본과 저장 시각만 바꾸고 단계도 알림도 건드리지 않는다. 횟수 제한이 없다. 더 고칠 수 없는 때는 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [GuideScenesDto] guideScenesDto (required):
  Future<ProductionGuideModel?> saveProductionGuideDraft(
    String id,
    GuideScenesDto guideScenesDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await saveProductionGuideDraftWithHttpInfo(
      id,
      guideScenesDto,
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
        'ProductionGuideModel',
      ) as ProductionGuideModel;
    }
    return null;
  }
}

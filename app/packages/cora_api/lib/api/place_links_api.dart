//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class PlaceLinksApi {
  PlaceLinksApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// \"맞아요\". 같은 답을 다시 보내면 200, 반대 답이면 409, 그 사이 다른 가게가 연결했으면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> confirmMyPlaceLinkWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/stores/me/place-links/{id}/confirm'.replaceAll('{id}', id);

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

  /// \"맞아요\". 같은 답을 다시 보내면 200, 반대 답이면 409, 그 사이 다른 가게가 연결했으면 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<PlaceLinkCardModel?> confirmMyPlaceLink(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await confirmMyPlaceLinkWithHttpInfo(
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
        'PlaceLinkCardModel',
      ) as PlaceLinkCardModel;
    }
    return null;
  }

  /// \"이 가게가 맞나요?\" 확인을 기다리는 카드(최신순 최대 20개).
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> listMyPendingPlaceLinksWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/stores/me/place-links/pending';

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

  /// \"이 가게가 맞나요?\" 확인을 기다리는 카드(최신순 최대 20개).
  Future<PendingPlaceLinksModel?> listMyPendingPlaceLinks({
    Future<void>? abortTrigger,
  }) async {
    final response = await listMyPendingPlaceLinksWithHttpInfo(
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
        'PendingPlaceLinksModel',
      ) as PendingPlaceLinksModel;
    }
    return null;
  }

  /// \"아니에요\". 같은 답을 다시 보내면 200, 반대 답이면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> rejectMyPlaceLinkWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/stores/me/place-links/{id}/reject'.replaceAll('{id}', id);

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

  /// \"아니에요\". 같은 답을 다시 보내면 200, 반대 답이면 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<PlaceLinkCardModel?> rejectMyPlaceLink(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await rejectMyPlaceLinkWithHttpInfo(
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
        'PlaceLinkCardModel',
      ) as PlaceLinkCardModel;
    }
    return null;
  }

  /// 잘못 붙은 글을 뗀다. 점수 자동·확인 카드로 붙은 줄만 받고, 지도 링크·운영자 줄은 409다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> unlinkMyPlaceLinkWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/stores/me/place-links/{id}/unlink'.replaceAll('{id}', id);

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

  /// 잘못 붙은 글을 뗀다. 점수 자동·확인 카드로 붙은 줄만 받고, 지도 링크·운영자 줄은 409다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<PlaceLinkCardModel?> unlinkMyPlaceLink(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await unlinkMyPlaceLinkWithHttpInfo(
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
        'PlaceLinkCardModel',
      ) as PlaceLinkCardModel;
    }
    return null;
  }
}

//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class FeaturedPostReportsApi {
  FeaturedPostReportsApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 광고주가 릴스·카드의 대표 게시물을 신고한다. 서로 다른 세 광고주가 신고하면 그 게시물은 숨겨지고 운영자에게 알림이 간다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///   대표 게시물 id
  ///
  /// * [CreateFeaturedPostReportDto] createFeaturedPostReportDto (required):
  Future<Response> reportFeaturedPostWithHttpInfo(
    String id,
    CreateFeaturedPostReportDto createFeaturedPostReportDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/featured-posts/{id}/reports'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = createFeaturedPostReportDto;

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

  /// 광고주가 릴스·카드의 대표 게시물을 신고한다. 서로 다른 세 광고주가 신고하면 그 게시물은 숨겨지고 운영자에게 알림이 간다.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///   대표 게시물 id
  ///
  /// * [CreateFeaturedPostReportDto] createFeaturedPostReportDto (required):
  Future<FeaturedPostReportCreatedModel?> reportFeaturedPost(
    String id,
    CreateFeaturedPostReportDto createFeaturedPostReportDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await reportFeaturedPostWithHttpInfo(
      id,
      createFeaturedPostReportDto,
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
        'FeaturedPostReportCreatedModel',
      ) as FeaturedPostReportCreatedModel;
    }
    return null;
  }
}

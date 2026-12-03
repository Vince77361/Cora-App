//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class FeedApi {
  FeedApi([ApiClient? apiClient]) : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 광고주의 릴스 피드(대표 게시물 10개씩). 광고주 계정만(크리에이터 403, 가게 없으면 404). 이 순환에서 본 것은 빼고, 다 봤으면 순환 번호를 올려 처음부터. 끝이면 nextCursor가 null. 틀린 커서는 400.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] cursor:
  ///   이전 응답의 nextCursor. 없으면 지금 시각 기준으로 처음부터 읽는다. 값이 틀리면 400.
  Future<Response> listReelsWithHttpInfo({
    String? cursor,
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/feed/reels';

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    if (cursor != null) {
      queryParams.addAll(_queryParams('', 'cursor', cursor));
    }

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

  /// 광고주의 릴스 피드(대표 게시물 10개씩). 광고주 계정만(크리에이터 403, 가게 없으면 404). 이 순환에서 본 것은 빼고, 다 봤으면 순환 번호를 올려 처음부터. 끝이면 nextCursor가 null. 틀린 커서는 400.
  ///
  /// Parameters:
  ///
  /// * [String] cursor:
  ///   이전 응답의 nextCursor. 없으면 지금 시각 기준으로 처음부터 읽는다. 값이 틀리면 400.
  Future<ReelsPageModel?> listReels({
    String? cursor,
    Future<void>? abortTrigger,
  }) async {
    final response = await listReelsWithHttpInfo(
      cursor: cursor,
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
        'ReelsPageModel',
      ) as ReelsPageModel;
    }
    return null;
  }

  /// 릴스 한 칸에 1초 이상 머문 것을 본 기록으로 남긴다(지금 순환 번호, 이미 있으면 무시). 지금 보이지 않는 게시물이면 404.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [RecordReelViewDto] recordReelViewDto (required):
  Future<Response> recordReelViewWithHttpInfo(
    RecordReelViewDto recordReelViewDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/feed/reels/views';

    // ignore: prefer_final_locals
    Object? postBody = recordReelViewDto;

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

  /// 릴스 한 칸에 1초 이상 머문 것을 본 기록으로 남긴다(지금 순환 번호, 이미 있으면 무시). 지금 보이지 않는 게시물이면 404.
  ///
  /// Parameters:
  ///
  /// * [RecordReelViewDto] recordReelViewDto (required):
  Future<void> recordReelView(
    RecordReelViewDto recordReelViewDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await recordReelViewWithHttpInfo(
      recordReelViewDto,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
  }
}

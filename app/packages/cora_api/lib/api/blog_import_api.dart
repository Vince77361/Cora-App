//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BlogImportApi {
  BlogImportApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 블로그 RSS의 소개글(채널 설명)에서 코드를 찾는다. 못 찾으면 200에 verified: false
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> checkBlogVerificationWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/creators/me/blog/verification/check';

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

  /// 블로그 RSS의 소개글(채널 설명)에서 코드를 찾는다. 못 찾으면 200에 verified: false
  Future<BlogVerificationModel?> checkBlogVerification({
    Future<void>? abortTrigger,
  }) async {
    final response = await checkBlogVerificationWithHttpInfo(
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
        'BlogVerificationModel',
      ) as BlogVerificationModel;
    }
    return null;
  }

  /// 고른 사진만 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts). 받지 못한 사진은 failed
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [ImportBlogPhotosDto] importBlogPhotosDto (required):
  Future<Response> importBlogPhotosWithHttpInfo(
    ImportBlogPhotosDto importBlogPhotosDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/creators/me/blog/posts/import';

    // ignore: prefer_final_locals
    Object? postBody = importBlogPhotosDto;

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

  /// 고른 사진만 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts). 받지 못한 사진은 failed
  ///
  /// Parameters:
  ///
  /// * [ImportBlogPhotosDto] importBlogPhotosDto (required):
  Future<BlogPhotoImportModel?> importBlogPhotos(
    ImportBlogPhotosDto importBlogPhotosDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await importBlogPhotosWithHttpInfo(
      importBlogPhotosDto,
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
        'BlogPhotoImportModel',
      ) as BlogPhotoImportModel;
    }
    return null;
  }

  /// 본인 확인된 블로그의 최근 글(최대 20)과 사진 후보(글마다 최대 10). 저장하지 않는다. 확인 안 됨 403, 너무 자주 부르면 429
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> listBlogPostsWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/creators/me/blog/posts';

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

  /// 본인 확인된 블로그의 최근 글(최대 20)과 사진 후보(글마다 최대 10). 저장하지 않는다. 확인 안 됨 403, 너무 자주 부르면 429
  Future<List<BlogPostCandidateModel>?> listBlogPosts({
    Future<void>? abortTrigger,
  }) async {
    final response = await listBlogPostsWithHttpInfo(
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
              responseBody, 'List<BlogPostCandidateModel>') as List)
          .cast<BlogPostCandidateModel>()
          .toList(growable: false);
    }
    return null;
  }

  /// 블로그 본인 확인 코드를 받는다(이미 있으면 같은 코드). 프로필에 블로그 아이디가 없으면 409
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> startBlogVerificationWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/creators/me/blog/verification';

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

  /// 블로그 본인 확인 코드를 받는다(이미 있으면 같은 코드). 프로필에 블로그 아이디가 없으면 409
  Future<BlogVerificationModel?> startBlogVerification({
    Future<void>? abortTrigger,
  }) async {
    final response = await startBlogVerificationWithHttpInfo(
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
        'BlogVerificationModel',
      ) as BlogVerificationModel;
    }
    return null;
  }
}

//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class UploadsApi {
  UploadsApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  ///
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [CreateFeaturedVideoUploadDto] createFeaturedVideoUploadDto (required):
  Future<Response> createFeaturedVideoUploadWithHttpInfo(
    CreateFeaturedVideoUploadDto createFeaturedVideoUploadDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/uploads/featured-video';

    // ignore: prefer_final_locals
    Object? postBody = createFeaturedVideoUploadDto;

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
  /// * [CreateFeaturedVideoUploadDto] createFeaturedVideoUploadDto (required):
  Future<FeaturedVideoUploadModel?> createFeaturedVideoUpload(
    CreateFeaturedVideoUploadDto createFeaturedVideoUploadDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await createFeaturedVideoUploadWithHttpInfo(
      createFeaturedVideoUploadDto,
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
        'FeaturedVideoUploadModel',
      ) as FeaturedVideoUploadModel;
    }
    return null;
  }

  ///
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [CreatePhotoUploadDto] createPhotoUploadDto (required):
  Future<Response> createPhotoUploadWithHttpInfo(
    CreatePhotoUploadDto createPhotoUploadDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/uploads/photos';

    // ignore: prefer_final_locals
    Object? postBody = createPhotoUploadDto;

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
  /// * [CreatePhotoUploadDto] createPhotoUploadDto (required):
  Future<PhotoUploadModel?> createPhotoUpload(
    CreatePhotoUploadDto createPhotoUploadDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await createPhotoUploadWithHttpInfo(
      createPhotoUploadDto,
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
        'PhotoUploadModel',
      ) as PhotoUploadModel;
    }
    return null;
  }
}

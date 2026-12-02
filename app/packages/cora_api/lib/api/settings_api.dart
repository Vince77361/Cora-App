//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SettingsApi {
  SettingsApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 계정·설정 첫 화면 요약. 카드, 인스타그램, 켜진 알림 수, 지급 계좌(크리에이터), 보관함 수. 역할을 안 골랐으면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> getSettingsSummaryWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/me/settings';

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

  /// 계정·설정 첫 화면 요약. 카드, 인스타그램, 켜진 알림 수, 지급 계좌(크리에이터), 보관함 수. 역할을 안 골랐으면 409.
  Future<SettingsSummaryModel?> getSettingsSummary({
    Future<void>? abortTrigger,
  }) async {
    final response = await getSettingsSummaryWithHttpInfo(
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
        'SettingsSummaryModel',
      ) as SettingsSummaryModel;
    }
    return null;
  }
}

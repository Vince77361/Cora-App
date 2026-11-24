//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class KeepApi {
  KeepApi([ApiClient? apiClient]) : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 재협업 인사 글을 만든다. 글만 돌려주고 메시지는 보내지 않는다(대화방 입력란에 넣고 보내기는 본인이 누른다). 대화방이 닫혔으면 409, 하루(한국 날짜) 10번을 넘으면 429, 글을 만들지 못하면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> createReconnectGreetingWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/keep-entries/{id}/greeting'.replaceAll('{id}', id);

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

  /// 재협업 인사 글을 만든다. 글만 돌려주고 메시지는 보내지 않는다(대화방 입력란에 넣고 보내기는 본인이 누른다). 대화방이 닫혔으면 409, 하루(한국 날짜) 10번을 넘으면 429, 글을 만들지 못하면 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<ReconnectGreetingModel?> createReconnectGreeting(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await createReconnectGreetingWithHttpInfo(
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
        'ReconnectGreetingModel',
      ) as ReconnectGreetingModel;
    }
    return null;
  }

  /// 내 보관함(끝난 협업). 내 줄만, 끝난 지 최근인 것부터. tab으로 전체·완료한 협업·무산된 상대를 거른다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [KeepEntriesTab] tab:
  ///   all(기본): 이번만 할래요를 고른 완료 줄을 뺀 전체, completed: 완료한 협업, dropped: 무산된 상대.
  Future<Response> listKeepEntriesWithHttpInfo({
    KeepEntriesTab? tab,
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/keep-entries';

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    if (tab != null) {
      queryParams.addAll(_queryParams('', 'tab', tab));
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

  /// 내 보관함(끝난 협업). 내 줄만, 끝난 지 최근인 것부터. tab으로 전체·완료한 협업·무산된 상대를 거른다.
  ///
  /// Parameters:
  ///
  /// * [KeepEntriesTab] tab:
  ///   all(기본): 이번만 할래요를 고른 완료 줄을 뺀 전체, completed: 완료한 협업, dropped: 무산된 상대.
  Future<List<KeepEntryModel>?> listKeepEntries({
    KeepEntriesTab? tab,
    Future<void>? abortTrigger,
  }) async {
    final response = await listKeepEntriesWithHttpInfo(
      tab: tab,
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
              responseBody, 'List<KeepEntryModel>') as List)
          .cast<KeepEntryModel>()
          .toList(growable: false);
    }
    return null;
  }

  /// 내 보관함 줄의 다음에 가능한 날과 희망 제작비를 고친다(완료한 줄도 된다). 남의 줄은 404.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [UpdateKeepEntryDto] updateKeepEntryDto (required):
  Future<Response> updateKeepEntryWithHttpInfo(
    String id,
    UpdateKeepEntryDto updateKeepEntryDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/keep-entries/{id}'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = updateKeepEntryDto;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>['application/json'];

    return apiClient.invokeAPI(
      path,
      'PATCH',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  /// 내 보관함 줄의 다음에 가능한 날과 희망 제작비를 고친다(완료한 줄도 된다). 남의 줄은 404.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [UpdateKeepEntryDto] updateKeepEntryDto (required):
  Future<KeepEntryModel?> updateKeepEntry(
    String id,
    UpdateKeepEntryDto updateKeepEntryDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await updateKeepEntryWithHttpInfo(
      id,
      updateKeepEntryDto,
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
        'KeepEntryModel',
      ) as KeepEntryModel;
    }
    return null;
  }
}

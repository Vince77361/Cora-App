//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftsApi {
  DraftsApi([ApiClient? apiClient]) : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 올라가는 중인 판본을 버린다(크리에이터만). 파일도 지운다. 이미 제출했으면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<Response> abandonDraftVersionWithHttpInfo(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/drafts/{draftId}'.replaceAll('{draftId}', draftId);

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    const contentTypes = <String>[];

    return apiClient.invokeAPI(
      path,
      'DELETE',
      queryParams,
      postBody,
      headerParams,
      formParams,
      contentTypes.isEmpty ? null : contentTypes.first,
      abortTrigger: abortTrigger,
    );
  }

  /// 올라가는 중인 판본을 버린다(크리에이터만). 파일도 지운다. 이미 제출했으면 409.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<void> abandonDraftVersion(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    final response = await abandonDraftVersionWithHttpInfo(
      draftId,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
  }

  /// 이 판본(v{n})의 게시를 승인한다(브랜드만). 양쪽이 광고 표시를 확인해야 하고(아니면 409), 보내는 version이 판본 번호와 다르면 400, 최신 판본이 아니면 409 STALE_VERSION(details.latestVersion, details.latestDraftId). 승인하면 협업이 APPROVED가 되고 크리에이터에게 알림이 간다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  ///
  /// * [ApproveDraftDto] approveDraftDto (required):
  Future<Response> approveDraftVersionWithHttpInfo(
    String draftId,
    ApproveDraftDto approveDraftDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/drafts/{draftId}/approve'.replaceAll('{draftId}', draftId);

    // ignore: prefer_final_locals
    Object? postBody = approveDraftDto;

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

  /// 이 판본(v{n})의 게시를 승인한다(브랜드만). 양쪽이 광고 표시를 확인해야 하고(아니면 409), 보내는 version이 판본 번호와 다르면 400, 최신 판본이 아니면 409 STALE_VERSION(details.latestVersion, details.latestDraftId). 승인하면 협업이 APPROVED가 되고 크리에이터에게 알림이 간다.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  ///
  /// * [ApproveDraftDto] approveDraftDto (required):
  Future<DraftVersionModel?> approveDraftVersion(
    String draftId,
    ApproveDraftDto approveDraftDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await approveDraftVersionWithHttpInfo(
      draftId,
      approveDraftDto,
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
        'DraftVersionModel',
      ) as DraftVersionModel;
    }
    return null;
  }

  /// 초안 제출을 마친다(크리에이터만). 저장소의 실제 파일이 선언과 다르거나 없으면 409. 한 번만 성공하고, 첫 판본이면 GUIDED에서 REVIEWING으로 올라간다. 브랜드에게 알림이 간다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<Response> completeDraftVersionWithHttpInfo(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/drafts/{draftId}/complete'.replaceAll('{draftId}', draftId);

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

  /// 초안 제출을 마친다(크리에이터만). 저장소의 실제 파일이 선언과 다르거나 없으면 409. 한 번만 성공하고, 첫 판본이면 GUIDED에서 REVIEWING으로 올라간다. 브랜드에게 알림이 간다.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<DraftVersionModel?> completeDraftVersion(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    final response = await completeDraftVersionWithHttpInfo(
      draftId,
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
        'DraftVersionModel',
      ) as DraftVersionModel;
    }
    return null;
  }

  /// 초안에 댓글을 남긴다(당사자만, 최신 판본이 검토 중일 때만). 영상은 초, 카드뉴스는 장 번호, 블로그는 본문 또는 사진 번호에 단다. 한 개에 300자. 이전 판본이거나 게시 승인 뒤면 409. 상대에게 알림이 간다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  ///
  /// * [CreateDraftCommentDto] createDraftCommentDto (required):
  Future<Response> createDraftCommentWithHttpInfo(
    String draftId,
    CreateDraftCommentDto createDraftCommentDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/drafts/{draftId}/comments'.replaceAll('{draftId}', draftId);

    // ignore: prefer_final_locals
    Object? postBody = createDraftCommentDto;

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

  /// 초안에 댓글을 남긴다(당사자만, 최신 판본이 검토 중일 때만). 영상은 초, 카드뉴스는 장 번호, 블로그는 본문 또는 사진 번호에 단다. 한 개에 300자. 이전 판본이거나 게시 승인 뒤면 409. 상대에게 알림이 간다.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  ///
  /// * [CreateDraftCommentDto] createDraftCommentDto (required):
  Future<DraftCommentModel?> createDraftComment(
    String draftId,
    CreateDraftCommentDto createDraftCommentDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await createDraftCommentWithHttpInfo(
      draftId,
      createDraftCommentDto,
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
        'DraftCommentModel',
      ) as DraftCommentModel;
    }
    return null;
  }

  /// 초안 판본과 파일 읽기 주소(당사자만, 제출된 판본만). 주소는 1시간짜리 서명 주소이고 당사자가 아니면 404라 주소를 만들지 않는다. 파일이 정리된 판본은 주소가 null이고 파일 번호는 남는다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<Response> getDraftVersionWithHttpInfo(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/drafts/{draftId}'.replaceAll('{draftId}', draftId);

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

  /// 초안 판본과 파일 읽기 주소(당사자만, 제출된 판본만). 주소는 1시간짜리 서명 주소이고 당사자가 아니면 404라 주소를 만들지 않는다. 파일이 정리된 판본은 주소가 null이고 파일 번호는 남는다.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<DraftVersionModel?> getDraftVersion(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    final response = await getDraftVersionWithHttpInfo(
      draftId,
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
        'DraftVersionModel',
      ) as DraftVersionModel;
    }
    return null;
  }

  /// 이어 올리기 토큰을 다시 발급한다(크리에이터만, 올라가는 중인 판본만). 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 쓴다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<Response> reissueDraftUploadTokensWithHttpInfo(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/drafts/{draftId}/upload-tokens'.replaceAll('{draftId}', draftId);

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

  /// 이어 올리기 토큰을 다시 발급한다(크리에이터만, 올라가는 중인 판본만). 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 쓴다.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  Future<DraftUploadModel?> reissueDraftUploadTokens(
    String draftId, {
    Future<void>? abortTrigger,
  }) async {
    final response = await reissueDraftUploadTokensWithHttpInfo(
      draftId,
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

  /// 내 쪽 \"광고 표시를 확인했어요\"를 켜거나 끈다(당사자만). 상대의 확인은 바뀌지 않는다. 최신 판본이 검토 중이고 게시 승인 전일 때만이고, 아니면 409. 확인은 판본마다 따로다.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  ///
  /// * [SetAdDisclosureDto] setAdDisclosureDto (required):
  Future<Response> setDraftAdDisclosureWithHttpInfo(
    String draftId,
    SetAdDisclosureDto setAdDisclosureDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/drafts/{draftId}/ad-disclosure'.replaceAll('{draftId}', draftId);

    // ignore: prefer_final_locals
    Object? postBody = setAdDisclosureDto;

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

  /// 내 쪽 \"광고 표시를 확인했어요\"를 켜거나 끈다(당사자만). 상대의 확인은 바뀌지 않는다. 최신 판본이 검토 중이고 게시 승인 전일 때만이고, 아니면 409. 확인은 판본마다 따로다.
  ///
  /// Parameters:
  ///
  /// * [String] draftId (required):
  ///
  /// * [SetAdDisclosureDto] setAdDisclosureDto (required):
  Future<DraftVersionModel?> setDraftAdDisclosure(
    String draftId,
    SetAdDisclosureDto setAdDisclosureDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await setDraftAdDisclosureWithHttpInfo(
      draftId,
      setAdDisclosureDto,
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
        'DraftVersionModel',
      ) as DraftVersionModel;
    }
    return null;
  }
}

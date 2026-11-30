//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BidsApi {
  BidsApi([ApiClient? apiClient]) : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> getBidBudgetWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/bids/budget';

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

  /// 이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.
  Future<BidBudgetModel?> getBidBudget({
    Future<void>? abortTrigger,
  }) async {
    final response = await getBidBudgetWithHttpInfo(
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
        'BidBudgetModel',
      ) as BidBudgetModel;
    }
    return null;
  }

  /// 이번 주 입찰 후보(최대 20명). 가까운 지역 → 받고 싶은 분야 일치 → 대표 게시물을 최근에 올린 순.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] first:
  ///   맨 앞에 둘 크리에이터(입찰 결과의 다시 입찰). 후보가 아니면 무시한다.
  Future<Response> listBidCandidatesWithHttpInfo({
    String? first,
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/bids/candidates';

    // ignore: prefer_final_locals
    Object? postBody;

    final queryParams = <QueryParam>[];
    final headerParams = <String, String>{};
    final formParams = <String, String>{};

    if (first != null) {
      queryParams.addAll(_queryParams('', 'first', first));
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

  /// 이번 주 입찰 후보(최대 20명). 가까운 지역 → 받고 싶은 분야 일치 → 대표 게시물을 최근에 올린 순.
  ///
  /// Parameters:
  ///
  /// * [String] first:
  ///   맨 앞에 둘 크리에이터(입찰 결과의 다시 입찰). 후보가 아니면 무시한다.
  Future<List<BidCandidateModel>?> listBidCandidates({
    String? first,
    Future<void>? abortTrigger,
  }) async {
    final response = await listBidCandidatesWithHttpInfo(
      first: first,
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
              responseBody, 'List<BidCandidateModel>') as List)
          .cast<BidCandidateModel>()
          .toList(growable: false);
    }
    return null;
  }

  /// 이번 주에 보낸 입찰과 결과 숫자(수락·대기·거절). 최근에 보낸 순. 거절 이유는 싣지 않는다.
  ///
  /// Note: This method returns the HTTP [Response].
  Future<Response> listBidResultsWithHttpInfo({
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/bids/results';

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

  /// 이번 주에 보낸 입찰과 결과 숫자(수락·대기·거절). 최근에 보낸 순. 거절 이유는 싣지 않는다.
  Future<BidResultsModel?> listBidResults({
    Future<void>? abortTrigger,
  }) async {
    final response = await listBidResultsWithHttpInfo(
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
        'BidResultsModel',
      ) as BidResultsModel;
    }
    return null;
  }

  /// 이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [PassBidDto] passBidDto (required):
  Future<Response> passBidCandidateWithHttpInfo(
    PassBidDto passBidDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/bids/passes';

    // ignore: prefer_final_locals
    Object? postBody = passBidDto;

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

  /// 이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.
  ///
  /// Parameters:
  ///
  /// * [PassBidDto] passBidDto (required):
  Future<void> passBidCandidate(
    PassBidDto passBidDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await passBidCandidateWithHttpInfo(
      passBidDto,
      abortTrigger: abortTrigger,
    );
    if (response.statusCode >= HttpStatus.badRequest) {
      throw ApiException(response.statusCode, await _decodeBodyBytes(response));
    }
  }

  /// 크리에이터에게 입찰을 보낸다(조회수 수당, 상한 = 입찰 금액, 응답 기한 2일). 금액이 30,000·50,000·100,000원이 아니면 400, 이번 주 예산이 없으면 409(details.reason BUDGET_MISSING), 후보가 아니면 404, 남은 예산을 넘으면 409(details.reason BUDGET_EXCEEDED, details.remaining), 열린 오퍼가 있으면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [PlaceBidDto] placeBidDto (required):
  Future<Response> placeBidWithHttpInfo(
    PlaceBidDto placeBidDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/bids';

    // ignore: prefer_final_locals
    Object? postBody = placeBidDto;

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

  /// 크리에이터에게 입찰을 보낸다(조회수 수당, 상한 = 입찰 금액, 응답 기한 2일). 금액이 30,000·50,000·100,000원이 아니면 400, 이번 주 예산이 없으면 409(details.reason BUDGET_MISSING), 후보가 아니면 404, 남은 예산을 넘으면 409(details.reason BUDGET_EXCEEDED, details.remaining), 열린 오퍼가 있으면 409.
  ///
  /// Parameters:
  ///
  /// * [PlaceBidDto] placeBidDto (required):
  Future<SentOfferModel?> placeBid(
    PlaceBidDto placeBidDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await placeBidWithHttpInfo(
      placeBidDto,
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
        'SentOfferModel',
      ) as SentOfferModel;
    }
    return null;
  }

  /// 이번 주 입찰 예산을 정하거나 바꾼다. 30,000~10,000,000원, 10,000원 단위(아니면 400). 이미 쓴 금액보다 적으면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [SetBidBudgetDto] setBidBudgetDto (required):
  Future<Response> setBidBudgetWithHttpInfo(
    SetBidBudgetDto setBidBudgetDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path = r'/bids/budget';

    // ignore: prefer_final_locals
    Object? postBody = setBidBudgetDto;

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

  /// 이번 주 입찰 예산을 정하거나 바꾼다. 30,000~10,000,000원, 10,000원 단위(아니면 400). 이미 쓴 금액보다 적으면 409.
  ///
  /// Parameters:
  ///
  /// * [SetBidBudgetDto] setBidBudgetDto (required):
  Future<BidBudgetModel?> setBidBudget(
    SetBidBudgetDto setBidBudgetDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await setBidBudgetWithHttpInfo(
      setBidBudgetDto,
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
        'BidBudgetModel',
      ) as BidBudgetModel;
    }
    return null;
  }
}

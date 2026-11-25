//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DeliveryApi {
  DeliveryApi([ApiClient? apiClient])
      : apiClient = apiClient ?? defaultApiClient;

  final ApiClient apiClient;

  /// 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠를 확인한다(\"납품 확인\"). 제공 혜택만 오퍼는 이때 끝나고, 돈이 있는 오퍼는 측정·정산 일정대로 지급된다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약이거나 확인할 수 없는 상태면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<Response> confirmDeliveryWithHttpInfo(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/collaborations/{id}/delivery/confirm'.replaceAll('{id}', id);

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

  /// 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠를 확인한다(\"납품 확인\"). 제공 혜택만 오퍼는 이때 끝나고, 돈이 있는 오퍼는 측정·정산 일정대로 지급된다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약이거나 확인할 수 없는 상태면 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  Future<CollaborationModel?> confirmDelivery(
    String id, {
    Future<void>? abortTrigger,
  }) async {
    final response = await confirmDeliveryWithHttpInfo(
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
        'CollaborationModel',
      ) as CollaborationModel;
    }
    return null;
  }

  /// 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠에 이의한다(\"문제가 있어요\"). 확인 기한 안에 한 번만 할 수 있고, 협업이 멈추며 운영팀이 확인한다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약·기한이 지난 뒤·이미 확인하거나 이의한 뒤·멈춘 상태면 409.
  ///
  /// Note: This method returns the HTTP [Response].
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [DisputeDeliveryDto] disputeDeliveryDto (required):
  Future<Response> disputeDeliveryWithHttpInfo(
    String id,
    DisputeDeliveryDto disputeDeliveryDto, {
    Future<void>? abortTrigger,
  }) async {
    // ignore: prefer_const_declarations
    final path =
        r'/collaborations/{id}/delivery/dispute'.replaceAll('{id}', id);

    // ignore: prefer_final_locals
    Object? postBody = disputeDeliveryDto;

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

  /// 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠에 이의한다(\"문제가 있어요\"). 확인 기한 안에 한 번만 할 수 있고, 협업이 멈추며 운영팀이 확인한다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약·기한이 지난 뒤·이미 확인하거나 이의한 뒤·멈춘 상태면 409.
  ///
  /// Parameters:
  ///
  /// * [String] id (required):
  ///
  /// * [DisputeDeliveryDto] disputeDeliveryDto (required):
  Future<CollaborationModel?> disputeDelivery(
    String id,
    DisputeDeliveryDto disputeDeliveryDto, {
    Future<void>? abortTrigger,
  }) async {
    final response = await disputeDeliveryWithHttpInfo(
      id,
      disputeDeliveryDto,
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
        'CollaborationModel',
      ) as CollaborationModel;
    }
    return null;
  }
}

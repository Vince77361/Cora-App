# cora_api.api.DeliveryApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**confirmDelivery**](DeliveryApi.md#confirmdelivery) | **POST** /collaborations/{id}/delivery/confirm | 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠를 확인한다(\"납품 확인\"). 제공 혜택만 오퍼는 이때 끝나고, 돈이 있는 오퍼는 측정·정산 일정대로 지급된다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약이거나 확인할 수 없는 상태면 409.
[**disputeDelivery**](DeliveryApi.md#disputedelivery) | **POST** /collaborations/{id}/delivery/dispute | 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠에 이의한다(\"문제가 있어요\"). 확인 기한 안에 한 번만 할 수 있고, 협업이 멈추며 운영팀이 확인한다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약·기한이 지난 뒤·이미 확인하거나 이의한 뒤·멈춘 상태면 409.


# **confirmDelivery**
> CollaborationModel confirmDelivery(id)

맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠를 확인한다(\"납품 확인\"). 제공 혜택만 오퍼는 이때 끝나고, 돈이 있는 오퍼는 측정·정산 일정대로 지급된다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약이거나 확인할 수 없는 상태면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DeliveryApi();
final id = id_example; // String | 

try {
    final result = api_instance.confirmDelivery(id);
    print(result);
} catch (e) {
    print('Exception when calling DeliveryApi->confirmDelivery: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**CollaborationModel**](CollaborationModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **disputeDelivery**
> CollaborationModel disputeDelivery(id, disputeDeliveryDto)

맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠에 이의한다(\"문제가 있어요\"). 확인 기한 안에 한 번만 할 수 있고, 협업이 멈추며 운영팀이 확인한다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약·기한이 지난 뒤·이미 확인하거나 이의한 뒤·멈춘 상태면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DeliveryApi();
final id = id_example; // String | 
final disputeDeliveryDto = DisputeDeliveryDto(); // DisputeDeliveryDto | 

try {
    final result = api_instance.disputeDelivery(id, disputeDeliveryDto);
    print(result);
} catch (e) {
    print('Exception when calling DeliveryApi->disputeDelivery: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 
 **disputeDeliveryDto** | [**DisputeDeliveryDto**](DisputeDeliveryDto.md)|  | 

### Return type

[**CollaborationModel**](CollaborationModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


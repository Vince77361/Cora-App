# cora_api.api.RetrospectivesApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**getMyRetrospective**](RetrospectivesApi.md#getmyretrospective) | **GET** /collaborations/{id}/retrospective | 내가 쓴 회고(나만 보는 기록). 아직 쓰지 않았거나, 당사자가 아니거나, 상대의 것만 있으면 404.
[**saveMyRetrospective**](RetrospectivesApi.md#savemyretrospective) | **PUT** /collaborations/{id}/retrospective | 내 회고를 저장하거나 고친다(당사자만, 정산이 끝난 협업만 — 아니면 409). 내 역할의 항목이 아니면 400. 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 응답의 newProposal이 \"새 제안 만들기\"가 열 곳이다.


# **getMyRetrospective**
> RetrospectiveModel getMyRetrospective(id)

내가 쓴 회고(나만 보는 기록). 아직 쓰지 않았거나, 당사자가 아니거나, 상대의 것만 있으면 404.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = RetrospectivesApi();
final id = id_example; // String | 

try {
    final result = api_instance.getMyRetrospective(id);
    print(result);
} catch (e) {
    print('Exception when calling RetrospectivesApi->getMyRetrospective: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**RetrospectiveModel**](RetrospectiveModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **saveMyRetrospective**
> RetrospectiveModel saveMyRetrospective(id, saveRetrospectiveDto)

내 회고를 저장하거나 고친다(당사자만, 정산이 끝난 협업만 — 아니면 409). 내 역할의 항목이 아니면 400. 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 응답의 newProposal이 \"새 제안 만들기\"가 열 곳이다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = RetrospectivesApi();
final id = id_example; // String | 
final saveRetrospectiveDto = SaveRetrospectiveDto(); // SaveRetrospectiveDto | 

try {
    final result = api_instance.saveMyRetrospective(id, saveRetrospectiveDto);
    print(result);
} catch (e) {
    print('Exception when calling RetrospectivesApi->saveMyRetrospective: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 
 **saveRetrospectiveDto** | [**SaveRetrospectiveDto**](SaveRetrospectiveDto.md)|  | 

### Return type

[**RetrospectiveModel**](RetrospectiveModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


# cora_api.api.DiscoveryApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**listStoreInterests**](DiscoveryApi.md#liststoreinterests) | **GET** /discovery/store-interests | 사장님 저장함: tab=saved는 내가 저장한 크리에이터, tab=sent는 내가 하트를 보낸 크리에이터(서로 관심 표지 포함). 가게 계정만 쓴다. 보낸 제안은 GET /offers/proposals를 쓴다.
[**putDecision**](DiscoveryApi.md#putdecision) | **PUT** /discovery/decisions | 하트(LIKE)·넘김(PASS)·저장(HOLD)을 저장한다. 사장님만 크리에이터에게(campaign 없음) 결정하며 협업을 만들지 않는다. 크리에이터의 가게 넘김은 PUT /discovery/store-passes/{storeId}를 쓴다.
[**putPassReason**](DiscoveryApi.md#putpassreason) | **PUT** /discovery/decisions/pass-reason | 넘긴 카드에 이유를 남긴다. 이유 없이 넘기는 것은 이 호출을 하지 않는 것이다.
[**putStorePass**](DiscoveryApi.md#putstorepass) | **PUT** /discovery/store-passes/{storeId} | 가게 카드를 넘긴다(가게 카드의 하트는 지원 API로 보낸다).
[**undoLastDecision**](DiscoveryApi.md#undolastdecision) | **DELETE** /discovery/decisions/last | 오늘(한국 날짜) 내가 가장 나중에 한 결정을 지운다. 오늘 한 결정이 없으면 본문 없이 200이다. 서로 관심이 된 결정(사장님은 하트를 보낸 크리에이터가 그 가게에 지원해 있을 때)은 409다.


# **listStoreInterests**
> List<StoreInterestCardModel> listStoreInterests(tab)

사장님 저장함: tab=saved는 내가 저장한 크리에이터, tab=sent는 내가 하트를 보낸 크리에이터(서로 관심 표지 포함). 가게 계정만 쓴다. 보낸 제안은 GET /offers/proposals를 쓴다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DiscoveryApi();
final tab = ; // StoreInterestTab | saved(기본) = 내가 저장한 크리에이터, sent = 내가 하트를 보낸 크리에이터.

try {
    final result = api_instance.listStoreInterests(tab);
    print(result);
} catch (e) {
    print('Exception when calling DiscoveryApi->listStoreInterests: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **tab** | [**StoreInterestTab**](.md)| saved(기본) = 내가 저장한 크리에이터, sent = 내가 하트를 보낸 크리에이터. | [optional] 

### Return type

[**List<StoreInterestCardModel>**](StoreInterestCardModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **putDecision**
> DecisionResultModel putDecision(putDecisionDto)

하트(LIKE)·넘김(PASS)·저장(HOLD)을 저장한다. 사장님만 크리에이터에게(campaign 없음) 결정하며 협업을 만들지 않는다. 크리에이터의 가게 넘김은 PUT /discovery/store-passes/{storeId}를 쓴다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DiscoveryApi();
final putDecisionDto = PutDecisionDto(); // PutDecisionDto | 

try {
    final result = api_instance.putDecision(putDecisionDto);
    print(result);
} catch (e) {
    print('Exception when calling DiscoveryApi->putDecision: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **putDecisionDto** | [**PutDecisionDto**](PutDecisionDto.md)|  | 

### Return type

[**DecisionResultModel**](DecisionResultModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **putPassReason**
> putPassReason(passReasonDto)

넘긴 카드에 이유를 남긴다. 이유 없이 넘기는 것은 이 호출을 하지 않는 것이다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DiscoveryApi();
final passReasonDto = PassReasonDto(); // PassReasonDto | 

try {
    api_instance.putPassReason(passReasonDto);
} catch (e) {
    print('Exception when calling DiscoveryApi->putPassReason: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **passReasonDto** | [**PassReasonDto**](PassReasonDto.md)|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **putStorePass**
> putStorePass(storeId)

가게 카드를 넘긴다(가게 카드의 하트는 지원 API로 보낸다).

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DiscoveryApi();
final storeId = storeId_example; // String | 

try {
    api_instance.putStorePass(storeId);
} catch (e) {
    print('Exception when calling DiscoveryApi->putStorePass: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **storeId** | **String**|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **undoLastDecision**
> UndoneDecisionModel undoLastDecision()

오늘(한국 날짜) 내가 가장 나중에 한 결정을 지운다. 오늘 한 결정이 없으면 본문 없이 200이다. 서로 관심이 된 결정(사장님은 하트를 보낸 크리에이터가 그 가게에 지원해 있을 때)은 409다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DiscoveryApi();

try {
    final result = api_instance.undoLastDecision();
    print(result);
} catch (e) {
    print('Exception when calling DiscoveryApi->undoLastDecision: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**UndoneDecisionModel**](UndoneDecisionModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


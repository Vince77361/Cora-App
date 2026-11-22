# cora_api.api.GuidesApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**getProductionGuide**](GuidesApi.md#getproductionguide) | **GET** /collaborations/{id}/guide | 기획 가이드(당사자만, 브랜드 계약만, 계약 체결 뒤). 크리에이터가 처음 읽으면 두 열과 제안 장면 세 개로 만든다. 브랜드는 검토 요청 전이면 장면이 비어 있고 행을 만들지 않는다. 브랜드 응답에는 크리에이터의 작업본이 없다.
[**requestGuideReview**](GuidesApi.md#requestguidereview) | **POST** /collaborations/{id}/guide/review-request | 브랜드에 검토 요청(크리에이터만). 사본을 만들고 첫 요청이면 CONTRACTED에서 GUIDED로 올린다. 브랜드에게 알림이 간다. 더 고칠 수 없는 때와 동시에 온 두 번째 요청은 409.
[**requestGuideRevision**](GuidesApi.md#requestguiderevision) | **POST** /collaborations/{id}/guide/revision-request | 방향 수정 요청(브랜드만). 수정 범위가 기획안 기준 1회이고 GUIDED이며 제출된 초안이 없고 요청한 적이 없을 때만, 아니면 409. 크리에이터에게 알림이 간다.
[**saveProductionGuideDraft**](GuidesApi.md#saveproductionguidedraft) | **PUT** /collaborations/{id}/guide | 나만 보는 초안 저장(크리에이터만). 작업본과 저장 시각만 바꾸고 단계도 알림도 건드리지 않는다. 횟수 제한이 없다. 더 고칠 수 없는 때는 409.


# **getProductionGuide**
> ProductionGuideModel getProductionGuide(id)

기획 가이드(당사자만, 브랜드 계약만, 계약 체결 뒤). 크리에이터가 처음 읽으면 두 열과 제안 장면 세 개로 만든다. 브랜드는 검토 요청 전이면 장면이 비어 있고 행을 만들지 않는다. 브랜드 응답에는 크리에이터의 작업본이 없다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = GuidesApi();
final id = id_example; // String | 

try {
    final result = api_instance.getProductionGuide(id);
    print(result);
} catch (e) {
    print('Exception when calling GuidesApi->getProductionGuide: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**ProductionGuideModel**](ProductionGuideModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **requestGuideReview**
> ProductionGuideModel requestGuideReview(id, guideScenesDto)

브랜드에 검토 요청(크리에이터만). 사본을 만들고 첫 요청이면 CONTRACTED에서 GUIDED로 올린다. 브랜드에게 알림이 간다. 더 고칠 수 없는 때와 동시에 온 두 번째 요청은 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = GuidesApi();
final id = id_example; // String | 
final guideScenesDto = GuideScenesDto(); // GuideScenesDto | 

try {
    final result = api_instance.requestGuideReview(id, guideScenesDto);
    print(result);
} catch (e) {
    print('Exception when calling GuidesApi->requestGuideReview: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 
 **guideScenesDto** | [**GuideScenesDto**](GuideScenesDto.md)|  | 

### Return type

[**ProductionGuideModel**](ProductionGuideModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **requestGuideRevision**
> ProductionGuideModel requestGuideRevision(id)

방향 수정 요청(브랜드만). 수정 범위가 기획안 기준 1회이고 GUIDED이며 제출된 초안이 없고 요청한 적이 없을 때만, 아니면 409. 크리에이터에게 알림이 간다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = GuidesApi();
final id = id_example; // String | 

try {
    final result = api_instance.requestGuideRevision(id);
    print(result);
} catch (e) {
    print('Exception when calling GuidesApi->requestGuideRevision: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**ProductionGuideModel**](ProductionGuideModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **saveProductionGuideDraft**
> ProductionGuideModel saveProductionGuideDraft(id, guideScenesDto)

나만 보는 초안 저장(크리에이터만). 작업본과 저장 시각만 바꾸고 단계도 알림도 건드리지 않는다. 횟수 제한이 없다. 더 고칠 수 없는 때는 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = GuidesApi();
final id = id_example; // String | 
final guideScenesDto = GuideScenesDto(); // GuideScenesDto | 

try {
    final result = api_instance.saveProductionGuideDraft(id, guideScenesDto);
    print(result);
} catch (e) {
    print('Exception when calling GuidesApi->saveProductionGuideDraft: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 
 **guideScenesDto** | [**GuideScenesDto**](GuideScenesDto.md)|  | 

### Return type

[**ProductionGuideModel**](ProductionGuideModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


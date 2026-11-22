# cora_api.api.CollaborationDraftsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**allowExtraDraftRevision**](CollaborationDraftsApi.md#allowextradraftrevision) | **POST** /collaborations/{id}/drafts/allow-extra | 수정을 한 번 더 허용한다(브랜드만). 검토 중이고 허용한 횟수를 다 썼을 때만이고, 아니면 409. 크리에이터에게 알림이 간다.
[**createDraftVersion**](CollaborationDraftsApi.md#createdraftversion) | **POST** /collaborations/{id}/drafts | 새 초안 판본을 만들고 파일마다 이어 올리기 토큰을 발급한다(크리에이터만). 올라가는 중인 판본이 있으면 버리고 새로 시작한다. 기획 방향을 검토 요청하기 전, 승인 뒤, 방향 수정 요청 중, 허용 횟수를 다 쓴 때는 409.
[**getDraftOverview**](CollaborationDraftsApi.md#getdraftoverview) | **GET** /collaborations/{id}/drafts | 초안 올리기와 판본 목록(당사자만, 브랜드 계약만). 올라가는 중인 판본은 크리에이터에게만 보인다.


# **allowExtraDraftRevision**
> DraftOverviewModel allowExtraDraftRevision(id)

수정을 한 번 더 허용한다(브랜드만). 검토 중이고 허용한 횟수를 다 썼을 때만이고, 아니면 409. 크리에이터에게 알림이 간다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = CollaborationDraftsApi();
final id = id_example; // String | 

try {
    final result = api_instance.allowExtraDraftRevision(id);
    print(result);
} catch (e) {
    print('Exception when calling CollaborationDraftsApi->allowExtraDraftRevision: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**DraftOverviewModel**](DraftOverviewModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **createDraftVersion**
> DraftUploadModel createDraftVersion(id, createDraftVersionDto)

새 초안 판본을 만들고 파일마다 이어 올리기 토큰을 발급한다(크리에이터만). 올라가는 중인 판본이 있으면 버리고 새로 시작한다. 기획 방향을 검토 요청하기 전, 승인 뒤, 방향 수정 요청 중, 허용 횟수를 다 쓴 때는 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = CollaborationDraftsApi();
final id = id_example; // String | 
final createDraftVersionDto = CreateDraftVersionDto(); // CreateDraftVersionDto | 

try {
    final result = api_instance.createDraftVersion(id, createDraftVersionDto);
    print(result);
} catch (e) {
    print('Exception when calling CollaborationDraftsApi->createDraftVersion: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 
 **createDraftVersionDto** | [**CreateDraftVersionDto**](CreateDraftVersionDto.md)|  | 

### Return type

[**DraftUploadModel**](DraftUploadModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getDraftOverview**
> DraftOverviewModel getDraftOverview(id)

초안 올리기와 판본 목록(당사자만, 브랜드 계약만). 올라가는 중인 판본은 크리에이터에게만 보인다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = CollaborationDraftsApi();
final id = id_example; // String | 

try {
    final result = api_instance.getDraftOverview(id);
    print(result);
} catch (e) {
    print('Exception when calling CollaborationDraftsApi->getDraftOverview: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**DraftOverviewModel**](DraftOverviewModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


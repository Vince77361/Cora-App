# cora_api.api.DraftsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**abandonDraftVersion**](DraftsApi.md#abandondraftversion) | **DELETE** /drafts/{draftId} | 올라가는 중인 판본을 버린다(크리에이터만). 파일도 지운다. 이미 제출했으면 409.
[**reissueDraftUploadTokens**](DraftsApi.md#reissuedraftuploadtokens) | **POST** /drafts/{draftId}/upload-tokens | 이어 올리기 토큰을 다시 발급한다(크리에이터만, 올라가는 중인 판본만). 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 쓴다.


# **abandonDraftVersion**
> abandonDraftVersion(draftId)

올라가는 중인 판본을 버린다(크리에이터만). 파일도 지운다. 이미 제출했으면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DraftsApi();
final draftId = draftId_example; // String | 

try {
    api_instance.abandonDraftVersion(draftId);
} catch (e) {
    print('Exception when calling DraftsApi->abandonDraftVersion: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **draftId** | **String**|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **reissueDraftUploadTokens**
> DraftUploadModel reissueDraftUploadTokens(draftId)

이어 올리기 토큰을 다시 발급한다(크리에이터만, 올라가는 중인 판본만). 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 쓴다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DraftsApi();
final draftId = draftId_example; // String | 

try {
    final result = api_instance.reissueDraftUploadTokens(draftId);
    print(result);
} catch (e) {
    print('Exception when calling DraftsApi->reissueDraftUploadTokens: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **draftId** | **String**|  | 

### Return type

[**DraftUploadModel**](DraftUploadModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


# cora_api.api.KeepApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**createReconnectGreeting**](KeepApi.md#createreconnectgreeting) | **POST** /keep-entries/{id}/greeting | 재협업 인사 글을 만든다. 글만 돌려주고 메시지는 보내지 않는다(대화방 입력란에 넣고 보내기는 본인이 누른다). 대화방이 닫혔으면 409, 하루(한국 날짜) 10번을 넘으면 429, 글을 만들지 못하면 409.
[**listKeepEntries**](KeepApi.md#listkeepentries) | **GET** /keep-entries | 내 보관함(끝난 협업). 내 줄만, 끝난 지 최근인 것부터. tab으로 전체·완료한 협업·무산된 상대를 거른다.
[**updateKeepEntry**](KeepApi.md#updatekeepentry) | **PATCH** /keep-entries/{id} | 내 보관함 줄의 다음에 가능한 날과 희망 제작비를 고친다(완료한 줄도 된다). 남의 줄은 404.


# **createReconnectGreeting**
> ReconnectGreetingModel createReconnectGreeting(id)

재협업 인사 글을 만든다. 글만 돌려주고 메시지는 보내지 않는다(대화방 입력란에 넣고 보내기는 본인이 누른다). 대화방이 닫혔으면 409, 하루(한국 날짜) 10번을 넘으면 429, 글을 만들지 못하면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = KeepApi();
final id = id_example; // String | 

try {
    final result = api_instance.createReconnectGreeting(id);
    print(result);
} catch (e) {
    print('Exception when calling KeepApi->createReconnectGreeting: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**ReconnectGreetingModel**](ReconnectGreetingModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listKeepEntries**
> List<KeepEntryModel> listKeepEntries(tab)

내 보관함(끝난 협업). 내 줄만, 끝난 지 최근인 것부터. tab으로 전체·완료한 협업·무산된 상대를 거른다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = KeepApi();
final tab = ; // KeepEntriesTab | all(기본): 이번만 할래요를 고른 완료 줄을 뺀 전체, completed: 완료한 협업, dropped: 무산된 상대.

try {
    final result = api_instance.listKeepEntries(tab);
    print(result);
} catch (e) {
    print('Exception when calling KeepApi->listKeepEntries: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **tab** | [**KeepEntriesTab**](.md)| all(기본): 이번만 할래요를 고른 완료 줄을 뺀 전체, completed: 완료한 협업, dropped: 무산된 상대. | [optional] 

### Return type

[**List<KeepEntryModel>**](KeepEntryModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **updateKeepEntry**
> KeepEntryModel updateKeepEntry(id, updateKeepEntryDto)

내 보관함 줄의 다음에 가능한 날과 희망 제작비를 고친다(완료한 줄도 된다). 남의 줄은 404.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = KeepApi();
final id = id_example; // String | 
final updateKeepEntryDto = UpdateKeepEntryDto(); // UpdateKeepEntryDto | 

try {
    final result = api_instance.updateKeepEntry(id, updateKeepEntryDto);
    print(result);
} catch (e) {
    print('Exception when calling KeepApi->updateKeepEntry: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 
 **updateKeepEntryDto** | [**UpdateKeepEntryDto**](UpdateKeepEntryDto.md)|  | 

### Return type

[**KeepEntryModel**](KeepEntryModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


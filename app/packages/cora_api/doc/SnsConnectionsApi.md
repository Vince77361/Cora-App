# cora_api.api.SnsConnectionsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**beginSnsConnect**](SnsConnectionsApi.md#beginsnsconnect) | **POST** /sns/connections/{platform}/connect | 
[**completeSnsConnect**](SnsConnectionsApi.md#completesnsconnect) | **POST** /sns/connections/{platform}/connect/complete | 
[**disconnectSns**](SnsConnectionsApi.md#disconnectsns) | **DELETE** /sns/connections/{platform} | 
[**listSnsConnections**](SnsConnectionsApi.md#listsnsconnections) | **GET** /sns/connections | 내 인스타그램·틱톡·스레드 연결 목록(해제된 연결은 빠진다)


# **beginSnsConnect**
> SnsConnectUrlModel beginSnsConnect(platform)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = SnsConnectionsApi();
final platform = platform_example; // String | `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.

try {
    final result = api_instance.beginSnsConnect(platform);
    print(result);
} catch (e) {
    print('Exception when calling SnsConnectionsApi->beginSnsConnect: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **platform** | **String**| `instagram`, `tiktok` 또는 `threads`. 그 밖은 404. | 

### Return type

[**SnsConnectUrlModel**](SnsConnectUrlModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **completeSnsConnect**
> SnsConnectionModel completeSnsConnect(platform, completeSnsConnectDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = SnsConnectionsApi();
final platform = platform_example; // String | `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.
final completeSnsConnectDto = CompleteSnsConnectDto(); // CompleteSnsConnectDto | 

try {
    final result = api_instance.completeSnsConnect(platform, completeSnsConnectDto);
    print(result);
} catch (e) {
    print('Exception when calling SnsConnectionsApi->completeSnsConnect: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **platform** | **String**| `instagram`, `tiktok` 또는 `threads`. 그 밖은 404. | 
 **completeSnsConnectDto** | [**CompleteSnsConnectDto**](CompleteSnsConnectDto.md)|  | 

### Return type

[**SnsConnectionModel**](SnsConnectionModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **disconnectSns**
> disconnectSns(platform)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = SnsConnectionsApi();
final platform = platform_example; // String | `instagram`, `tiktok` 또는 `threads`. 그 밖은 404.

try {
    api_instance.disconnectSns(platform);
} catch (e) {
    print('Exception when calling SnsConnectionsApi->disconnectSns: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **platform** | **String**| `instagram`, `tiktok` 또는 `threads`. 그 밖은 404. | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listSnsConnections**
> List<SnsConnectionModel> listSnsConnections()

내 인스타그램·틱톡·스레드 연결 목록(해제된 연결은 빠진다)

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = SnsConnectionsApi();

try {
    final result = api_instance.listSnsConnections();
    print(result);
} catch (e) {
    print('Exception when calling SnsConnectionsApi->listSnsConnections: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**List<SnsConnectionModel>**](SnsConnectionModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


# cora_api.api.DevicesApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**registerDevice**](DevicesApi.md#registerdevice) | **PUT** /devices | 푸시 기기 토큰을 등록한다. 같은 토큰이 다른 사용자에게 있으면 지금 사용자로 옮긴다. 로그인 뒤와 토큰이 바뀔 때 부른다.
[**unregisterDevice**](DevicesApi.md#unregisterdevice) | **DELETE** /devices/{token} | 내 기기 토큰의 등록을 푼다. 없거나 남의 것이어도 204다. 동의 전에도 열려 있다(동의 없이 로그아웃할 수 있어야 한다).


# **registerDevice**
> registerDevice(registerDeviceDto)

푸시 기기 토큰을 등록한다. 같은 토큰이 다른 사용자에게 있으면 지금 사용자로 옮긴다. 로그인 뒤와 토큰이 바뀔 때 부른다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DevicesApi();
final registerDeviceDto = RegisterDeviceDto(); // RegisterDeviceDto | 

try {
    api_instance.registerDevice(registerDeviceDto);
} catch (e) {
    print('Exception when calling DevicesApi->registerDevice: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **registerDeviceDto** | [**RegisterDeviceDto**](RegisterDeviceDto.md)|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **unregisterDevice**
> unregisterDevice(token)

내 기기 토큰의 등록을 푼다. 없거나 남의 것이어도 204다. 동의 전에도 열려 있다(동의 없이 로그아웃할 수 있어야 한다).

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = DevicesApi();
final token = token_example; // String | 

try {
    api_instance.unregisterDevice(token);
} catch (e) {
    print('Exception when calling DevicesApi->unregisterDevice: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **token** | **String**|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


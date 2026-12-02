# cora_api.api.SettingsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**getSettingsSummary**](SettingsApi.md#getsettingssummary) | **GET** /me/settings | 계정·설정 첫 화면 요약. 카드, 인스타그램, 켜진 알림 수, 지급 계좌(크리에이터), 보관함 수. 역할을 안 골랐으면 409.


# **getSettingsSummary**
> SettingsSummaryModel getSettingsSummary()

계정·설정 첫 화면 요약. 카드, 인스타그램, 켜진 알림 수, 지급 계좌(크리에이터), 보관함 수. 역할을 안 골랐으면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = SettingsApi();

try {
    final result = api_instance.getSettingsSummary();
    print(result);
} catch (e) {
    print('Exception when calling SettingsApi->getSettingsSummary: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**SettingsSummaryModel**](SettingsSummaryModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


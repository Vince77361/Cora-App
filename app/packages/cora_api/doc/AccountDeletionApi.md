# cora_api.api.AccountDeletionApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**deleteMe**](AccountDeletionApi.md#deleteme) | **DELETE** /me | 


# **deleteMe**
> AccountDeletionRequestedModel deleteMe()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = AccountDeletionApi();

try {
    final result = api_instance.deleteMe();
    print(result);
} catch (e) {
    print('Exception when calling AccountDeletionApi->deleteMe: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**AccountDeletionRequestedModel**](AccountDeletionRequestedModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


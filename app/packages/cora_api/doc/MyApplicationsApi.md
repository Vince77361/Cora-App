# cora_api.api.MyApplicationsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**listMyApplications**](MyApplicationsApi.md#listmyapplications) | **GET** /applications/mine | 


# **listMyApplications**
> List<MyApplicationModel> listMyApplications()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = MyApplicationsApi();

try {
    final result = api_instance.listMyApplications();
    print(result);
} catch (e) {
    print('Exception when calling MyApplicationsApi->listMyApplications: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**List<MyApplicationModel>**](MyApplicationModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


# cora_api.api.FeaturedPostReportsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**reportFeaturedPost**](FeaturedPostReportsApi.md#reportfeaturedpost) | **POST** /featured-posts/{id}/reports | 광고주가 릴스·카드의 대표 게시물을 신고한다. 서로 다른 세 광고주가 신고하면 그 게시물은 숨겨지고 운영자에게 알림이 간다.


# **reportFeaturedPost**
> FeaturedPostReportCreatedModel reportFeaturedPost(id, createFeaturedPostReportDto)

광고주가 릴스·카드의 대표 게시물을 신고한다. 서로 다른 세 광고주가 신고하면 그 게시물은 숨겨지고 운영자에게 알림이 간다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = FeaturedPostReportsApi();
final id = 38400000-8cf0-11bd-b23e-10b96e4ef00d; // String | 대표 게시물 id
final createFeaturedPostReportDto = CreateFeaturedPostReportDto(); // CreateFeaturedPostReportDto | 

try {
    final result = api_instance.reportFeaturedPost(id, createFeaturedPostReportDto);
    print(result);
} catch (e) {
    print('Exception when calling FeaturedPostReportsApi->reportFeaturedPost: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**| 대표 게시물 id | 
 **createFeaturedPostReportDto** | [**CreateFeaturedPostReportDto**](CreateFeaturedPostReportDto.md)|  | 

### Return type

[**FeaturedPostReportCreatedModel**](FeaturedPostReportCreatedModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


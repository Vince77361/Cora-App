# cora_api.api.BlogImportApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**checkBlogVerification**](BlogImportApi.md#checkblogverification) | **POST** /creators/me/blog/verification/check | 블로그 RSS의 소개글(채널 설명)에서 코드를 찾는다. 못 찾으면 200에 verified: false
[**importBlogPhotos**](BlogImportApi.md#importblogphotos) | **POST** /creators/me/blog/posts/import | 고른 사진만 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts). 받지 못한 사진은 failed
[**listBlogPosts**](BlogImportApi.md#listblogposts) | **GET** /creators/me/blog/posts | 본인 확인된 블로그의 최근 글(최대 20)과 사진 후보(글마다 최대 10). 저장하지 않는다. 확인 안 됨 403, 너무 자주 부르면 429
[**startBlogVerification**](BlogImportApi.md#startblogverification) | **POST** /creators/me/blog/verification | 블로그 본인 확인 코드를 받는다(이미 있으면 같은 코드). 프로필에 블로그 아이디가 없으면 409


# **checkBlogVerification**
> BlogVerificationModel checkBlogVerification()

블로그 RSS의 소개글(채널 설명)에서 코드를 찾는다. 못 찾으면 200에 verified: false

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BlogImportApi();

try {
    final result = api_instance.checkBlogVerification();
    print(result);
} catch (e) {
    print('Exception when calling BlogImportApi->checkBlogVerification: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**BlogVerificationModel**](BlogVerificationModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **importBlogPhotos**
> BlogPhotoImportModel importBlogPhotos(importBlogPhotosDto)

고른 사진만 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts). 받지 못한 사진은 failed

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BlogImportApi();
final importBlogPhotosDto = ImportBlogPhotosDto(); // ImportBlogPhotosDto | 

try {
    final result = api_instance.importBlogPhotos(importBlogPhotosDto);
    print(result);
} catch (e) {
    print('Exception when calling BlogImportApi->importBlogPhotos: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **importBlogPhotosDto** | [**ImportBlogPhotosDto**](ImportBlogPhotosDto.md)|  | 

### Return type

[**BlogPhotoImportModel**](BlogPhotoImportModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listBlogPosts**
> List<BlogPostCandidateModel> listBlogPosts()

본인 확인된 블로그의 최근 글(최대 20)과 사진 후보(글마다 최대 10). 저장하지 않는다. 확인 안 됨 403, 너무 자주 부르면 429

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BlogImportApi();

try {
    final result = api_instance.listBlogPosts();
    print(result);
} catch (e) {
    print('Exception when calling BlogImportApi->listBlogPosts: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**List<BlogPostCandidateModel>**](BlogPostCandidateModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **startBlogVerification**
> BlogVerificationModel startBlogVerification()

블로그 본인 확인 코드를 받는다(이미 있으면 같은 코드). 프로필에 블로그 아이디가 없으면 409

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BlogImportApi();

try {
    final result = api_instance.startBlogVerification();
    print(result);
} catch (e) {
    print('Exception when calling BlogImportApi->startBlogVerification: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**BlogVerificationModel**](BlogVerificationModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


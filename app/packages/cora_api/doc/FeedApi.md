# cora_api.api.FeedApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**listReels**](FeedApi.md#listreels) | **GET** /feed/reels | 광고주의 릴스 피드(대표 게시물 10개씩). 광고주 계정만(크리에이터 403, 가게 없으면 404). 이 순환에서 본 것은 빼고, 다 봤으면 순환 번호를 올려 처음부터. 끝이면 nextCursor가 null. 틀린 커서는 400.
[**recordReelView**](FeedApi.md#recordreelview) | **POST** /feed/reels/views | 릴스 한 칸에 1초 이상 머문 것을 본 기록으로 남긴다(지금 순환 번호, 이미 있으면 무시). 지금 보이지 않는 게시물이면 404.


# **listReels**
> ReelsPageModel listReels(cursor)

광고주의 릴스 피드(대표 게시물 10개씩). 광고주 계정만(크리에이터 403, 가게 없으면 404). 이 순환에서 본 것은 빼고, 다 봤으면 순환 번호를 올려 처음부터. 끝이면 nextCursor가 null. 틀린 커서는 400.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = FeedApi();
final cursor = cursor_example; // String | 이전 응답의 nextCursor. 없으면 지금 시각 기준으로 처음부터 읽는다. 값이 틀리면 400.

try {
    final result = api_instance.listReels(cursor);
    print(result);
} catch (e) {
    print('Exception when calling FeedApi->listReels: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **cursor** | **String**| 이전 응답의 nextCursor. 없으면 지금 시각 기준으로 처음부터 읽는다. 값이 틀리면 400. | [optional] 

### Return type

[**ReelsPageModel**](ReelsPageModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **recordReelView**
> recordReelView(recordReelViewDto)

릴스 한 칸에 1초 이상 머문 것을 본 기록으로 남긴다(지금 순환 번호, 이미 있으면 무시). 지금 보이지 않는 게시물이면 404.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = FeedApi();
final recordReelViewDto = RecordReelViewDto(); // RecordReelViewDto | 

try {
    api_instance.recordReelView(recordReelViewDto);
} catch (e) {
    print('Exception when calling FeedApi->recordReelView: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **recordReelViewDto** | [**RecordReelViewDto**](RecordReelViewDto.md)|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


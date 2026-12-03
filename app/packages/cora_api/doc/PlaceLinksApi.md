# cora_api.api.PlaceLinksApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**confirmMyPlaceLink**](PlaceLinksApi.md#confirmmyplacelink) | **POST** /stores/me/place-links/{id}/confirm | \"맞아요\". 같은 답을 다시 보내면 200, 반대 답이면 409, 그 사이 다른 가게가 연결했으면 409.
[**listMyPendingPlaceLinks**](PlaceLinksApi.md#listmypendingplacelinks) | **GET** /stores/me/place-links/pending | \"이 가게가 맞나요?\" 확인을 기다리는 카드(최신순 최대 20개).
[**rejectMyPlaceLink**](PlaceLinksApi.md#rejectmyplacelink) | **POST** /stores/me/place-links/{id}/reject | \"아니에요\". 같은 답을 다시 보내면 200, 반대 답이면 409.
[**unlinkMyPlaceLink**](PlaceLinksApi.md#unlinkmyplacelink) | **POST** /stores/me/place-links/{id}/unlink | 잘못 붙은 글을 뗀다. 점수 자동·확인 카드로 붙은 줄만 받고, 지도 링크·운영자 줄은 409다.


# **confirmMyPlaceLink**
> PlaceLinkCardModel confirmMyPlaceLink(id)

\"맞아요\". 같은 답을 다시 보내면 200, 반대 답이면 409, 그 사이 다른 가게가 연결했으면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = PlaceLinksApi();
final id = 38400000-8cf0-11bd-b23e-10b96e4ef00d; // String | 

try {
    final result = api_instance.confirmMyPlaceLink(id);
    print(result);
} catch (e) {
    print('Exception when calling PlaceLinksApi->confirmMyPlaceLink: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**PlaceLinkCardModel**](PlaceLinkCardModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listMyPendingPlaceLinks**
> PendingPlaceLinksModel listMyPendingPlaceLinks()

\"이 가게가 맞나요?\" 확인을 기다리는 카드(최신순 최대 20개).

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = PlaceLinksApi();

try {
    final result = api_instance.listMyPendingPlaceLinks();
    print(result);
} catch (e) {
    print('Exception when calling PlaceLinksApi->listMyPendingPlaceLinks: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**PendingPlaceLinksModel**](PendingPlaceLinksModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **rejectMyPlaceLink**
> PlaceLinkCardModel rejectMyPlaceLink(id)

\"아니에요\". 같은 답을 다시 보내면 200, 반대 답이면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = PlaceLinksApi();
final id = 38400000-8cf0-11bd-b23e-10b96e4ef00d; // String | 

try {
    final result = api_instance.rejectMyPlaceLink(id);
    print(result);
} catch (e) {
    print('Exception when calling PlaceLinksApi->rejectMyPlaceLink: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**PlaceLinkCardModel**](PlaceLinkCardModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **unlinkMyPlaceLink**
> PlaceLinkCardModel unlinkMyPlaceLink(id)

잘못 붙은 글을 뗀다. 점수 자동·확인 카드로 붙은 줄만 받고, 지도 링크·운영자 줄은 409다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = PlaceLinksApi();
final id = 38400000-8cf0-11bd-b23e-10b96e4ef00d; // String | 

try {
    final result = api_instance.unlinkMyPlaceLink(id);
    print(result);
} catch (e) {
    print('Exception when calling PlaceLinksApi->unlinkMyPlaceLink: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**PlaceLinkCardModel**](PlaceLinkCardModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


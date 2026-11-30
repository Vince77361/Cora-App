# cora_api.api.BidsApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**getBidBudget**](BidsApi.md#getbidbudget) | **GET** /bids/budget | 이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.
[**listBidCandidates**](BidsApi.md#listbidcandidates) | **GET** /bids/candidates | 이번 주 입찰 후보(최대 20명). 가까운 지역 → 받고 싶은 분야 일치 → 대표 게시물을 최근에 올린 순.
[**listBidResults**](BidsApi.md#listbidresults) | **GET** /bids/results | 이번 주에 보낸 입찰과 결과 숫자(수락·대기·거절). 최근에 보낸 순. 거절 이유는 싣지 않는다.
[**passBidCandidate**](BidsApi.md#passbidcandidate) | **POST** /bids/passes | 이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.
[**placeBid**](BidsApi.md#placebid) | **POST** /bids | 크리에이터에게 입찰을 보낸다(조회수 수당, 상한 = 입찰 금액, 응답 기한 2일). 금액이 30,000·50,000·100,000원이 아니면 400, 이번 주 예산이 없으면 409(details.reason BUDGET_MISSING), 후보가 아니면 404, 남은 예산을 넘으면 409(details.reason BUDGET_EXCEEDED, details.remaining), 열린 오퍼가 있으면 409.
[**setBidBudget**](BidsApi.md#setbidbudget) | **PUT** /bids/budget | 이번 주 입찰 예산을 정하거나 바꾼다. 30,000~10,000,000원, 10,000원 단위(아니면 400). 이미 쓴 금액보다 적으면 409.


# **getBidBudget**
> BidBudgetModel getBidBudget()

이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BidsApi();

try {
    final result = api_instance.getBidBudget();
    print(result);
} catch (e) {
    print('Exception when calling BidsApi->getBidBudget: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**BidBudgetModel**](BidBudgetModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listBidCandidates**
> List<BidCandidateModel> listBidCandidates(first)

이번 주 입찰 후보(최대 20명). 가까운 지역 → 받고 싶은 분야 일치 → 대표 게시물을 최근에 올린 순.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BidsApi();
final first = 38400000-8cf0-11bd-b23e-10b96e4ef00d; // String | 맨 앞에 둘 크리에이터(입찰 결과의 다시 입찰). 후보가 아니면 무시한다.

try {
    final result = api_instance.listBidCandidates(first);
    print(result);
} catch (e) {
    print('Exception when calling BidsApi->listBidCandidates: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **first** | **String**| 맨 앞에 둘 크리에이터(입찰 결과의 다시 입찰). 후보가 아니면 무시한다. | [optional] 

### Return type

[**List<BidCandidateModel>**](BidCandidateModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listBidResults**
> BidResultsModel listBidResults()

이번 주에 보낸 입찰과 결과 숫자(수락·대기·거절). 최근에 보낸 순. 거절 이유는 싣지 않는다.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BidsApi();

try {
    final result = api_instance.listBidResults();
    print(result);
} catch (e) {
    print('Exception when calling BidsApi->listBidResults: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**BidResultsModel**](BidResultsModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **passBidCandidate**
> passBidCandidate(passBidDto)

이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BidsApi();
final passBidDto = PassBidDto(); // PassBidDto | 

try {
    api_instance.passBidCandidate(passBidDto);
} catch (e) {
    print('Exception when calling BidsApi->passBidCandidate: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **passBidDto** | [**PassBidDto**](PassBidDto.md)|  | 

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **placeBid**
> SentOfferModel placeBid(placeBidDto)

크리에이터에게 입찰을 보낸다(조회수 수당, 상한 = 입찰 금액, 응답 기한 2일). 금액이 30,000·50,000·100,000원이 아니면 400, 이번 주 예산이 없으면 409(details.reason BUDGET_MISSING), 후보가 아니면 404, 남은 예산을 넘으면 409(details.reason BUDGET_EXCEEDED, details.remaining), 열린 오퍼가 있으면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BidsApi();
final placeBidDto = PlaceBidDto(); // PlaceBidDto | 

try {
    final result = api_instance.placeBid(placeBidDto);
    print(result);
} catch (e) {
    print('Exception when calling BidsApi->placeBid: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **placeBidDto** | [**PlaceBidDto**](PlaceBidDto.md)|  | 

### Return type

[**SentOfferModel**](SentOfferModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **setBidBudget**
> BidBudgetModel setBidBudget(setBidBudgetDto)

이번 주 입찰 예산을 정하거나 바꾼다. 30,000~10,000,000원, 10,000원 단위(아니면 400). 이미 쓴 금액보다 적으면 409.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = BidsApi();
final setBidBudgetDto = SetBidBudgetDto(); // SetBidBudgetDto | 

try {
    final result = api_instance.setBidBudget(setBidBudgetDto);
    print(result);
} catch (e) {
    print('Exception when calling BidsApi->setBidBudget: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **setBidBudgetDto** | [**SetBidBudgetDto**](SetBidBudgetDto.md)|  | 

### Return type

[**BidBudgetModel**](BidBudgetModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


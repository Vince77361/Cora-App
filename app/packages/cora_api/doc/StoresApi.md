# cora_api.api.StoresApi

## Load the API package
```dart
import 'package:cora_api/api.dart';
```

All URIs are relative to *http://localhost*

Method | HTTP request | Description
------------- | ------------- | -------------
[**advanceMyStoreOnboarding**](StoresApi.md#advancemystoreonboarding) | **POST** /stores/me/onboarding-step | 
[**analyzeMyStoreLinks**](StoresApi.md#analyzemystorelinks) | **POST** /stores/me/analyze | 
[**createMyStoreFromNaver**](StoresApi.md#createmystorefromnaver) | **POST** /stores/me/from-naver | 
[**createMyStoreManually**](StoresApi.md#createmystoremanually) | **POST** /stores/me/manual | 
[**deleteMyStoreTrialInfo**](StoresApi.md#deletemystoretrialinfo) | **DELETE** /stores/me/trial-info | 
[**findMyStoreBranches**](StoresApi.md#findmystorebranches) | **GET** /stores/me/branches | 
[**getMyStore**](StoresApi.md#getmystore) | **GET** /stores/me | 
[**getPublishedStore**](StoresApi.md#getpublishedstore) | **GET** /stores/{id} | 
[**listPublishedStores**](StoresApi.md#listpublishedstores) | **GET** /stores | 
[**markMyStoreTrialHintSeen**](StoresApi.md#markmystoretrialhintseen) | **POST** /stores/me/trial-info/hint-seen | 
[**publishMyStore**](StoresApi.md#publishmystore) | **POST** /stores/me/publish | 
[**putMyStoreTrialInfo**](StoresApi.md#putmystoretrialinfo) | **PUT** /stores/me/trial-info | 
[**searchNaverPlaces**](StoresApi.md#searchnaverplaces) | **GET** /stores/me/naver-search | 
[**setMyStoreDefaultTerms**](StoresApi.md#setmystoredefaultterms) | **PUT** /stores/me/default-terms | 
[**snoozeMyStoreTrialCompare**](StoresApi.md#snoozemystoretrialcompare) | **POST** /stores/me/trial-info/snooze | 
[**updateMyStore**](StoresApi.md#updatemystore) | **PATCH** /stores/me | 


# **advanceMyStoreOnboarding**
> MyStoreModel advanceMyStoreOnboarding(advanceOnboardingDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final advanceOnboardingDto = AdvanceOnboardingDto(); // AdvanceOnboardingDto | 

try {
    final result = api_instance.advanceMyStoreOnboarding(advanceOnboardingDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->advanceMyStoreOnboarding: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **advanceOnboardingDto** | [**AdvanceOnboardingDto**](AdvanceOnboardingDto.md)|  | 

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **analyzeMyStoreLinks**
> AnalyzeStoreLinksResultModel analyzeMyStoreLinks(analyzeLinksDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final analyzeLinksDto = AnalyzeLinksDto(); // AnalyzeLinksDto | 

try {
    final result = api_instance.analyzeMyStoreLinks(analyzeLinksDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->analyzeMyStoreLinks: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **analyzeLinksDto** | [**AnalyzeLinksDto**](AnalyzeLinksDto.md)|  | 

### Return type

[**AnalyzeStoreLinksResultModel**](AnalyzeStoreLinksResultModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **createMyStoreFromNaver**
> MyStoreModel createMyStoreFromNaver(createFromNaverDto)



고른 후보(placeKey)로 등록 중인 가게를 만든다. 서버가 다시 찾아 확인한다. 다른 계정이 이미 공개한 가게면 409(details.reason=PLACE_TAKEN).

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final createFromNaverDto = CreateFromNaverDto(); // CreateFromNaverDto | 

try {
    final result = api_instance.createMyStoreFromNaver(createFromNaverDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->createMyStoreFromNaver: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **createFromNaverDto** | [**CreateFromNaverDto**](CreateFromNaverDto.md)|  | 

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **createMyStoreManually**
> MyStoreModel createMyStoreManually(manualStoreDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final manualStoreDto = ManualStoreDto(); // ManualStoreDto | 

try {
    final result = api_instance.createMyStoreManually(manualStoreDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->createMyStoreManually: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **manualStoreDto** | [**ManualStoreDto**](ManualStoreDto.md)|  | 

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **deleteMyStoreTrialInfo**
> deleteMyStoreTrialInfo()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();

try {
    api_instance.deleteMyStoreTrialInfo();
} catch (e) {
    print('Exception when calling StoresApi->deleteMyStoreTrialInfo: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **findMyStoreBranches**
> List<StoreBranchModel> findMyStoreBranches(name)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final name = name_example; // String | 가게 이름.

try {
    final result = api_instance.findMyStoreBranches(name);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->findMyStoreBranches: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **name** | **String**| 가게 이름. | 

### Return type

[**List<StoreBranchModel>**](StoreBranchModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getMyStore**
> MyStoreModel getMyStore()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();

try {
    final result = api_instance.getMyStore();
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->getMyStore: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getPublishedStore**
> StoreDetailModel getPublishedStore(id)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final id = id_example; // String | 

try {
    final result = api_instance.getPublishedStore(id);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->getPublishedStore: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **id** | **String**|  | 

### Return type

[**StoreDetailModel**](StoreDetailModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listPublishedStores**
> List<StoreSummaryModel> listPublishedStores()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();

try {
    final result = api_instance.listPublishedStores();
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->listPublishedStores: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**List<StoreSummaryModel>**](StoreSummaryModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **markMyStoreTrialHintSeen**
> markMyStoreTrialHintSeen()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();

try {
    api_instance.markMyStoreTrialHintSeen();
} catch (e) {
    print('Exception when calling StoresApi->markMyStoreTrialHintSeen: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **publishMyStore**
> MyStoreModel publishMyStore()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();

try {
    final result = api_instance.publishMyStore();
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->publishMyStore: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **putMyStoreTrialInfo**
> MyStoreModel putMyStoreTrialInfo(trialInfoDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final trialInfoDto = TrialInfoDto(); // TrialInfoDto | 

try {
    final result = api_instance.putMyStoreTrialInfo(trialInfoDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->putMyStoreTrialInfo: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **trialInfoDto** | [**TrialInfoDto**](TrialInfoDto.md)|  | 

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **searchNaverPlaces**
> List<NaverPlaceCandidateModel> searchNaverPlaces(name, area)



네이버 지역 검색으로 가게 후보를 최대 5곳 찾는다. 사용자당 분당 10회, 넘으면 429.

### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final name = name_example; // String | 가게 이름.
final area = area_example; // String | 동네(선택). 같은 이름이 많을 때 좁힌다.

try {
    final result = api_instance.searchNaverPlaces(name, area);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->searchNaverPlaces: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **name** | **String**| 가게 이름. | 
 **area** | **String**| 동네(선택). 같은 이름이 많을 때 좁힌다. | [optional] 

### Return type

[**List<NaverPlaceCandidateModel>**](NaverPlaceCandidateModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **setMyStoreDefaultTerms**
> MyStoreModel setMyStoreDefaultTerms(setDefaultTermsDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final setDefaultTermsDto = SetDefaultTermsDto(); // SetDefaultTermsDto | 

try {
    final result = api_instance.setMyStoreDefaultTerms(setDefaultTermsDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->setMyStoreDefaultTerms: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **setDefaultTermsDto** | [**SetDefaultTermsDto**](SetDefaultTermsDto.md)|  | 

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **snoozeMyStoreTrialCompare**
> snoozeMyStoreTrialCompare()



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();

try {
    api_instance.snoozeMyStoreTrialCompare();
} catch (e) {
    print('Exception when calling StoresApi->snoozeMyStoreTrialCompare: $e\n');
}
```

### Parameters
This endpoint does not need any parameter.

### Return type

void (empty response body)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: Not defined

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **updateMyStore**
> MyStoreModel updateMyStore(updateStoreDto)



### Example
```dart
import 'package:cora_api/api.dart';
// TODO Configure HTTP Bearer authorization: bearer
// Case 1. Use String Token
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken('YOUR_ACCESS_TOKEN');
// Case 2. Use Function which generate token.
// String yourTokenGeneratorFunction() { ... }
//defaultApiClient.getAuthentication<HttpBearerAuth>('bearer').setAccessToken(yourTokenGeneratorFunction);

final api_instance = StoresApi();
final updateStoreDto = UpdateStoreDto(); // UpdateStoreDto | 

try {
    final result = api_instance.updateMyStore(updateStoreDto);
    print(result);
} catch (e) {
    print('Exception when calling StoresApi->updateMyStore: $e\n');
}
```

### Parameters

Name | Type | Description  | Notes
------------- | ------------- | ------------- | -------------
 **updateStoreDto** | [**UpdateStoreDto**](UpdateStoreDto.md)|  | 

### Return type

[**MyStoreModel**](MyStoreModel.md)

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)


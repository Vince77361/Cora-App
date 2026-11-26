# cora_api.model.MyStoreModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**address** | **String** | 사업장 주소. | 
**bestShootingTime** | **String** |  | 
**category** | **String** |  | 
**coverPhotoUrl** | **String** |  | 
**customerPhrases** | **List<String>** | 손님들이 자주 한 말. | [default to const []]
**defaultTerms** | [**OfferTermsModel**](OfferTermsModel.md) |  | 
**hours** | **String** |  | 
**id** | **String** |  | 
**industry** | [**IndustryCategory**](IndustryCategory.md) |  | 
**intro** | **String** |  | 
**name** | **String** |  | 
**naverFilledFields** | **List<String>** | 네이버에서 가져온 칸(name, category, industry, address, region). 사장님이 고치면 빠진다. 링크·직접 입력으로 만든 가게는 빈 목록이다. | [default to const []]
**neighborhood** | **String** |  | 
**onboardingStep** | [**StoreOnboardingStep**](StoreOnboardingStep.md) |  | 
**publicUrl** | **String** | 공개 주소(cora.page/l/{slug}). 주소 이름이 없으면 null. | 
**recruitLine** | **String** |  | 
**regionSido** | **String** |  | 
**regionSigungu** | **String** |  | 
**reservationRequired** | **bool** | 예약이 필요한 가게다. 크리에이터에게 방문 전에 예약하라는 안내를 보여 준다(설계 7.2, R17). | 
**seats** | **String** |  | 
**signatureMenu** | **String** |  | 
**slug** | **String** | 공개 주소 이름. 이름이 처음 생길 때 만들고 바꾸지 않는다. | 
**sourceLinks** | [**List<StoreSourceLinkModel>**](StoreSourceLinkModel.md) |  | [default to const []]
**status** | [**StoreStatus**](StoreStatus.md) |  | 
**tags** | **List<String>** | 꼬리표(# 없이). | [default to const []]
**trialBanner** | [**TrialBanner**](TrialBanner.md) | COMPARE: 종료일이 30일 안이라 비교를 보여 준다. HINT: 계약 정보를 넣으면 비교해 준다는 안내를 한 번 보여 준다. | 
**trialInfo** | [**TrialInfoModel**](TrialInfoModel.md) |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



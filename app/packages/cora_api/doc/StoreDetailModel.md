# cora_api.model.StoreDetailModel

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
**defaultTerms** | [**OfferTermsModel**](OfferTermsModel.md) |  | 
**hours** | **String** |  | 
**id** | **String** |  | 
**industry** | [**IndustryCategory**](IndustryCategory.md) |  | 
**intro** | **String** |  | 
**myApplicationStatus** | [**MyApplicationStatus**](MyApplicationStatus.md) | 내가 이 가게에 낸 지금 살아 있는 지원의 상태. 없으면 NONE. | 
**myOpenOffer** | [**MyOpenOfferModel**](MyOpenOfferModel.md) | 내가 이 가게와 주고받는 열린 오퍼(방금 거절해 되돌릴 수 있는 것 포함, 이때 myTurn은 false). 없으면 null. | 
**name** | **String** |  | 
**neighborhood** | **String** |  | 
**regionSido** | **String** |  | 
**regionSigungu** | **String** |  | 
**reservationRequired** | **bool** | 예약이 필요한 가게다. 크리에이터에게 방문 전에 예약하라는 안내를 보여 준다(설계 7.2, R17). | 
**seats** | **String** |  | 
**signatureMenu** | **String** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



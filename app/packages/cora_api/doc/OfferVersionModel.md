# cora_api.model.OfferVersionModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**authorParty** | [**OfferParty**](OfferParty.md) | 이 판본을 쓴 쪽. | 
**createdAt** | [**DateTime**](DateTime.md) |  | 
**deliveryDueDate** | **String** | 합의 납품일(한국 날짜, YYYY-MM-DD). 비어 있으면 결제 후 14일이다. | 
**idea** | **String** |  | 
**number** | **int** | 판본 번호. 1부터 시작한다. | 
**principles** | **List<String>** |  | [default to const []]
**series** | [**OfferVersionSeriesModel**](OfferVersionSeriesModel.md) |  | 
**terms** | [**OfferTermsModel**](OfferTermsModel.md) |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



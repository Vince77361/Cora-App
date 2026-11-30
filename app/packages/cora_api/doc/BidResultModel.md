# cora_api.model.BidResultModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**amount** | **int** | 입찰 금액(원). | 
**collaborationId** | **String** | 수락돼 만들어진 협업의 id. 수락 전이면 null. | 
**creator** | [**CreatorSummaryModel**](CreatorSummaryModel.md) |  | 
**offerId** | **String** |  | 
**paid** | **bool** | 수락된 협업의 결제가 승인됐으면 true. 그 뒤 환급·취소가 있어도 true다. | 
**respondDueAt** | [**DateTime**](DateTime.md) | 크리에이터의 응답 기한(보낸 때부터 2일, ISO 8601). | 
**sentAt** | [**DateTime**](DateTime.md) | 보낸 시각(ISO 8601). | 
**view** | [**OfferView**](OfferView.md) | 광고주에게 보이는 상태. 거절은 되돌리기 30초가 지나야 DECLINED로 보이고 그전에는 WAITING이다. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.ConversationOfferHeadModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**format** | [**ContentFormat**](ContentFormat.md) |  | 
**maxCashBurden** | **int** | 최대 현금 부담(원): 고정 현금 + 조회수 수당 상한. | 
**myTurn** | **bool** | 내가 응답할 차례면 true(제안함의 MY_TURN과 같은 계산). 기한이 지났거나 끝난 제안은 false. | 
**pieces** | **int** | 편 수. | 
**version** | **int** | 최신 판본의 번호. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



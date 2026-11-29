# cora_api.model.PutDecisionDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**decision** | [**SwipeDecisionKind**](SwipeDecisionKind.md) |  | 
**note** | **Object** | 사장님은 글을 받지 않아요(보내면 400). | [optional] 
**targetId** | **String** | 크리에이터(사용자)의 id. | 
**targetKind** | [**DecisionTargetKind**](DecisionTargetKind.md) | 사장님은 CREATOR만 보낸다. CAMPAIGN은 400이다. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



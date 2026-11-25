# cora_api.model.CollaborationDeliveryModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**confirmDueAt** | [**DateTime**](DateTime.md) | 확인 기한(링크 제출 + 48시간). 이 시각까지 확인하지 않으면 자동으로 확인된다. | 
**confirmedAt** | [**DateTime**](DateTime.md) | 확인된 시각. 확인 전이거나 이의 중이면 null. | 
**confirmedBy** | [**DeliveryConfirmedBy**](DeliveryConfirmedBy.md) | 확인한 쪽. COMMISSIONER: 사장님, AUTO: 기한이 지나 자동 확인, OPERATOR: 운영팀. 확인 전이면 null. | 
**status** | [**DeliveryStatus**](DeliveryStatus.md) | PENDING: 사장님 확인을 기다림, CONFIRMED: 확인됨, DISPUTED: 사장님이 문제가 있다고 알려 운영팀이 확인 중. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



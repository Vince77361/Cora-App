# cora_api.model.DisputeDeliveryDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**note** | **String** | 덧붙일 말(선택, 200자 이하). 운영팀만 본다. | [optional] 
**reason** | [**DeliveryDisputeReason**](DeliveryDisputeReason.md) | 이의 사유. LINK_BROKEN 링크가 열리지 않아요 / NOT_AS_AGREED 약속한 내용과 달라요 / POST_REMOVED 게시물이 삭제됐어요 / OTHER 그 밖의 문제. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.KeepNextActionModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**kind** | [**KeepNextActionKind**](KeepNextActionKind.md) | SEND_OFFER: 사장님이 오퍼 보내기, LIKE_CREATOR: 브랜드가 관심 보내기, APPLY_STORE: 크리에이터가 가게에 지원하기, LIKE_CAMPAIGN: 크리에이터가 브랜드의 진행 중인 캠페인에 관심 보내기. | 
**targetId** | **String** | SEND_OFFER·LIKE_CREATOR는 크리에이터, APPLY_STORE는 가게, LIKE_CAMPAIGN은 캠페인의 id. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.SendOfferDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**creatorId** | **String** | 오퍼를 받을 크리에이터의 ID. | 
**deliveryDueDate** | **String** | 합의 납품일(한국 날짜, YYYY-MM-DD). 비우거나 null이면 결제 후 14일이다. 오늘+4일부터 오늘+60일까지 고를 수 있다. | [optional] 
**format** | [**ContentFormat**](ContentFormat.md) |  | 
**reward** | [**RewardInputDto**](RewardInputDto.md) |  | 
**usageRights** | [**UsageRights**](UsageRights.md) | 없으면 가게의 기본 사용권. | [optional] 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



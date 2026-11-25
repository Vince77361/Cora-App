# cora_api.model.ProposeVersionDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**deliveryDueDate** | **String** | 합의 납품일(한국 날짜, YYYY-MM-DD). 비우면 앞 판본의 날짜를 그대로 쓰고, null이면 결제 후 14일로 되돌린다. 오늘+4일부터 오늘+60일까지 고를 수 있다. | [optional] 
**format** | [**ContentFormat**](ContentFormat.md) |  | 
**idea** | **String** | 내 방식의 한 줄 설명. 크리에이터만 쓴다. | [optional] 
**principles** | **List<String>** | 내가 지키는 원칙. 최대 3개, 각 10자까지. 크리에이터만 쓴다. | [optional] [default to const []]
**reward** | [**RewardInputDto**](RewardInputDto.md) |  | 
**seriesId** | **String** | 내 시리즈의 id. 이름·형식·설명이 판본에 사본으로 들어간다. 크리에이터만 쓴다. | [optional] 
**usageRights** | [**UsageRights**](UsageRights.md) | 없으면 앞 판본의 사용권. | [optional] 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



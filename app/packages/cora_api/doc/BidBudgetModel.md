# cora_api.model.BidBudgetModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**amount** | **int** | 이번 주 예산(원). 아직 정하지 않았으면 null. | 
**remaining** | **int** | 남은 예산(원). 예산이 없으면 null. | 
**sentCount** | **int** | 이번 주에 보낸 입찰의 수(상태와 상관없이). | 
**used** | **int** | 이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원). 수수료는 세지 않는다. | 
**weekStart** | [**DateTime**](DateTime.md) | 이번 주가 시작하는 한국 날짜(월요일), YYYY-MM-DD. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



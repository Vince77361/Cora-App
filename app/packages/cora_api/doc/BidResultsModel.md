# cora_api.model.BidResultsModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**bids** | [**List<BidResultModel>**](BidResultModel.md) | 이번 주에 보낸 입찰, 최근에 보낸 순. | [default to const []]
**budget** | **int** | 이번 주 예산(원). 아직 정하지 않았으면 null. | 
**counts** | [**BidResultCountsModel**](BidResultCountsModel.md) |  | 
**used** | **int** | 이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원). GET /bids/budget의 used와 같다. | 
**weekStart** | [**DateTime**](DateTime.md) | 이번 주가 시작하는 한국 날짜(월요일), YYYY-MM-DD. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



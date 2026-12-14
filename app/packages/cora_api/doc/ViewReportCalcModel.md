# cora_api.model.ViewReportCalcModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**cap** | **int** | 수당(조회수 또는 클릭) 상한(원). | 
**capApplied** | **bool** | 수당이 상한에 걸렸으면 true. | 
**fixedCash** | **int** | 고정 현금(원). 없으면 0. | 
**payout** | **int** | 크리에이터에게 가는 금액(원). | 
**ratePerThousand** | **int** | 단가(원). countUnit이 VIEW면 1,000회당, CLICK이면 1클릭당이다. | 
**refund** | **int** | 맡긴 쪽에게 돌아가는 금액(원). | 
**viewPay** | **int** | 수당(원). 조회수 또는 클릭으로 센 값에서 나온다. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.RewardConfigModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**clickRate** | [**RewardRangeModel**](RewardRangeModel.md) | 블로그 글의 클릭 단가. 1클릭당 원. | 
**countingDays** | **int** | 게시 뒤 조회수를 재는 기간(일). | 
**fixedCash** | [**FixedCashRangeModel**](FixedCashRangeModel.md) |  | 
**perViewCap** | [**RewardRangeModel**](RewardRangeModel.md) | 조회수 수당 상한(원). | 
**usageRightsDefault** | [**UsageRights**](UsageRights.md) |  | 
**viewRate** | [**RewardRangeModel**](RewardRangeModel.md) | 1,000회당 원. | 
**voucher** | [**VoucherDefaultsModel**](VoucherDefaultsModel.md) |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



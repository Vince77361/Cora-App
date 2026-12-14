# cora_api.model.CollaborationTermsModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**countUnit** | [**CountUnit**](CountUnit.md) | 수당을 무엇으로 세는가. VIEW: 조회수(단가는 1,000회당 원), CLICK: 블로그 추적 링크 클릭(단가는 1클릭당 원). 형식이 정한다. | 
**deliveryDueDate** | **String** | 합의한 납품일(한국 시간 YYYY-MM-DD, 그날 끝까지 링크를 제출한다). 날짜 없이 합의했거나 옛 협업이면 null이고 결제 뒤 14일이다. | 
**fixedCash** | **int** | 고정 현금(원). 없으면 0. | 
**format** | [**ContentFormat**](ContentFormat.md) |  | 
**maxCashBurden** | **int** | 최대 현금 부담. 고정 현금 + 조회수 수당 상한이다. | 
**perViewCap** | **int** | 수당(조회수 또는 클릭) 상한(원). countUnit과 상관없이 같은 뜻이다. 수당이 없으면 null. | 
**pieces** | **int** | 콘텐츠 편 수. 오퍼는 지금 한 편이다. | 
**settlementMethod** | [**SettlementMethod**](SettlementMethod.md) |  | 
**usageRights** | [**UsageRights**](UsageRights.md) |  | 
**viewRatePerThousand** | **int** | 수당 단가. countUnit이 VIEW면 1,000회당 원, CLICK이면 1클릭당 원이다. 수당이 없으면 null. | 
**voucherName** | **String** |  | 
**voucherPeople** | **int** |  | 
**voucherValue** | **int** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.MyApplicationModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**applicationId** | **String** |  | 
**appliedAt** | [**DateTime**](DateTime.md) | 지원한 시각(ISO 8601). | 
**photoUrl** | **String** | 가게 대표 사진의 URL. 없으면 null. | 
**status** | [**ApplicationStatus**](ApplicationStatus.md) | APPLIED: 지원 중. OFFERED: 이 지원에 오퍼가 나감. | 
**storeId** | **String** |  | 
**storeName** | **String** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



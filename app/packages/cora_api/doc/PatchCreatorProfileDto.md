# cora_api.model.PatchCreatorProfileDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**availableFrom** | [**DateTime**](DateTime.md) | 작업을 다시 받을 수 있는 날(YYYY-MM-DD, 한국 시간 오늘 포함 이후). null이면 지워요. | [optional] 
**bio** | **String** | 빈 값이나 null이면 소개를 지워요. | [optional] 
**customTags** | **List<String>** | 자유 꼬리표. 앞의 #은 떼고, 한글·영문·숫자·_ 12자까지 3개까지 저장해요. 보낸 목록으로 바꿔요. | [optional] [default to const []]
**displayName** | **String** |  | [optional] 
**feeBand** | [**FeeBand**](FeeBand.md) |  | [optional] 
**photoPath** | **String** |  | [optional] 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



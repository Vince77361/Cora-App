# cora_api.model.DraftUploadModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**draftId** | **String** |  | 
**uploadedFileIds** | **List<String>** | 토큰을 다시 받을 때 저장소가 선언한 크기·형식 그대로 가진 파일의 id. 이 파일은 다시 올리지 않고 제출(complete)만 하면 된다. 새 판본에서는 늘 빈 목록이다. | [default to const []]
**uploads** | [**List<DraftUploadTargetModel>**](DraftUploadTargetModel.md) | 아직 올릴 파일마다 하나. 편 순서, 편 안의 순서대로다. 새 판본에서는 모든 파일이고, 토큰을 다시 받을 때는 이미 다 올라간 파일을 뺀다. | [default to const []]
**version** | **int** | 초안 판본 번호. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



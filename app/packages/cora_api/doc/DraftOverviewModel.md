# cora_api.model.DraftOverviewModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**canAllowExtra** | **bool** | 브랜드가 지금 \"수정 한 번 더 허용\"을 할 수 있다. | 
**canUpload** | **bool** | 크리에이터가 지금 새 판본을 올릴 수 있다(기획 방향 검토 요청 뒤, 승인 전, 방향 수정 요청이 걸려 있지 않고, 허용 수가 남았을 때). | 
**exhausted** | **bool** | 허용한 판본 수를 다 썼다. | 
**format** | [**ContentFormat**](ContentFormat.md) |  | 
**maxVersions** | **int** | 올릴 수 있는 판본 수(수정 범위 + 브랜드가 더 허용한 횟수). | 
**pieces** | **int** | 계약한 편 수. | 
**uploading** | [**DraftUploadingModel**](DraftUploadingModel.md) | 올리는 중인 판본. 크리에이터에게만 있고 브랜드에게는 null. | 
**usedVersions** | **int** | 제출을 마친 판본 수. | 
**versions** | [**List<DraftVersionSummaryModel>**](DraftVersionSummaryModel.md) | 제출을 마친 판본. 최신이 먼저. | [default to const []]

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



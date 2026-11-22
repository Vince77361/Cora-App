# cora_api.model.ProductionGuideModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**brandDecides** | **List<String>** | \"브랜드가 정해요\" 열. | [default to const []]
**canEdit** | **bool** | 지금 나만 보는 초안 저장과 검토 요청을 할 수 있다. | 
**canRequestRevision** | **bool** | 브랜드가 지금 방향 수정을 요청할 수 있다. | 
**collaborationId** | **String** |  | 
**creatorDecides** | **List<String>** | \"내가 정해요\" 열. | [default to const []]
**draftSavedAt** | [**DateTime**](DateTime.md) | 나만 보는 초안을 마지막으로 저장한 시각. 브랜드에게는 늘 null. | 
**hasUnsharedChanges** | **bool** | 작업본이 브랜드에게 보낸 사본과 다르다(보낸 적이 없으면 장면이 있는 한 true). 브랜드에게는 늘 false. | 
**myRole** | [**CollaborationRole**](CollaborationRole.md) | 내 쪽. COMMISSIONER는 맡긴 쪽(브랜드), CREATOR는 크리에이터. | 
**revisionRequested** | **bool** | 브랜드가 방향 수정을 요청한 적이 있다. | 
**scenes** | **List<String>** | 장면 흐름 제안. 크리에이터에게는 작업본, 브랜드에게는 검토 요청으로 보낸 사본(요청 전이면 빈 배열). | [default to const []]
**sharedAt** | [**DateTime**](DateTime.md) | 브랜드에 검토 요청한 시각. 요청 전이면 null. | 
**termsVersion** | **int** | 합의 버전. 계약에 묶인 조건 판본 번호라 계약 뒤에는 바뀌지 않는다. | 
**title** | **String** | 그 판본의 콘텐츠 제목. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



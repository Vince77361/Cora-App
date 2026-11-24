# cora_api.model.DraftVersionModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**approval** | [**DraftApprovalModel**](DraftApprovalModel.md) |  | 
**canApprove** | **bool** | 브랜드가 지금 이 판본의 게시를 승인할 수 있다. | 
**canComment** | **bool** | 지금 댓글을 남길 수 있다. | 
**canConfirmAd** | **bool** | 지금 내 광고 표시 확인을 바꿀 수 있다. | 
**collaborationId** | **String** | 이 판본이 속한 협업. 알림으로 판본을 바로 열었을 때 앱이 협업 현황(단계, 허용 횟수)을 읽는 데 쓴다. | 
**comments** | [**List<DraftCommentModel>**](DraftCommentModel.md) |  | [default to const []]
**filesPurged** | **bool** | 협업이 끝난 뒤 정리 작업이 파일을 지웠다. 파일 번호와 댓글은 남는다. | 
**id** | **String** |  | 
**isLatest** | **bool** | 협업의 가장 최근 제출 판본이다. | 
**pieces** | [**List<DraftPieceModel>**](DraftPieceModel.md) |  | [default to const []]
**submittedAt** | [**DateTime**](DateTime.md) |  | 
**urlsExpireAt** | [**DateTime**](DateTime.md) | 읽기 주소가 만료되는 시각. 주소를 만들지 않았으면 null. | 
**version** | **int** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



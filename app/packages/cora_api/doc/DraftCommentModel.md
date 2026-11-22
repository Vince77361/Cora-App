# cora_api.model.DraftCommentModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**authorName** | **String** |  | 
**authorRole** | [**CollaborationRole**](CollaborationRole.md) |  | 
**createdAt** | [**DateTime**](DateTime.md) |  | 
**id** | **String** |  | 
**mine** | **bool** | 내가 쓴 댓글이다. | 
**pieceIndex** | **int** |  | 
**position** | **int** | SECOND면 초, IMAGE면 장 번호. BODY면 null. | 
**positionKind** | [**CommentPositionKind**](CommentPositionKind.md) | 댓글이 가리키는 곳의 종류. 영상은 SECOND, 사진은 IMAGE, 블로그 본문은 BODY. | 
**text** | **String** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.CreateDraftCommentDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**pieceIndex** | **int** |  | 
**position** | **int** | SECOND면 초(0부터), IMAGE면 장 번호(1부터). BODY면 보내지 않는다. | [optional] 
**positionKind** | [**CommentPositionKind**](CommentPositionKind.md) | 영상은 SECOND(초), 카드뉴스는 IMAGE(장 번호), 블로그는 BODY(본문 전체) 또는 IMAGE(사진 번호). | 
**text** | **String** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



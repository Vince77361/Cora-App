# cora_api.model.DraftPieceModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**bodyText** | **String** | 블로그 본문. | 
**fileCode** | **String** | 파일 번호(예: A12, 화면에는 #A12). 제출을 마칠 때 붙고 한 협업 안에서 겹치지 않으며 파일이 정리된 뒤에도 남는다. | 
**images** | **List<String?>** | 카드뉴스·블로그의 사진 읽기 주소(장 번호 순서). 정리된 파일은 null이고 칸은 남는다. | [default to const []]
**kind** | [**DraftPieceKind**](DraftPieceKind.md) |  | 
**pieceIndex** | **int** |  | 
**video** | [**DraftVideoModel**](DraftVideoModel.md) | 영상 편이면 영상, 아니면 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



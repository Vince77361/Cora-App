# cora_api.model.ReelItemModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**caption** | **String** |  | 
**creator** | [**ReelCreatorModel**](ReelCreatorModel.md) |  | 
**durationSec** | **int** | 영상 길이(초). PHOTO면 null. | 
**kind** | [**FeaturedPostKind**](FeaturedPostKind.md) | VIDEO는 videoUrl이 있는 영상. 영상 파일이 없는 옛 인스타그램 영상은 PHOTO(첫 화면 그림 한 장)로 내려간다. | 
**postId** | **String** | 대표 게시물 ID. 본 기록(POST /feed/reels/views)에 그대로 보낸다. | 
**posterUrl** | **String** | 사진이거나 영상의 첫 화면 그림 주소. | 
**videoUrl** | **String** | 영상 파일 주소(portfolio 버킷). PHOTO면 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



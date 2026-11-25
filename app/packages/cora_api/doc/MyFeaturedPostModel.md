# cora_api.model.MyFeaturedPostModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**caption** | **String** |  | 
**hidden** | **bool** | 대표 게시물 한도(3개)를 넘는 옛 게시물이면 true. 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다. | 
**id** | **String** |  | 
**instagramMediaId** | **String** | 인스타그램에서 가져왔으면 원본 게시물 ID. | 
**kind** | [**FeaturedPostKind**](FeaturedPostKind.md) |  | 
**mediaUrl** | **String** | 사진이나 영상 파일의 주소. | 
**photoUrl** | **String** | 카드에 보이는 그림. 썸네일이 있으면 썸네일, 없으면 사진. | 
**position** | **int** |  | 
**source_** | [**FeaturedPostSource**](FeaturedPostSource.md) |  | 
**sourceUrl** | **String** | 블로그에서 가져왔으면 원본 글 주소. 다른 출처는 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



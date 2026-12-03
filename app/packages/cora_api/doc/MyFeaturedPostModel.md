# cora_api.model.MyFeaturedPostModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**caption** | **String** |  | 
**durationSec** | **int** | 영상 길이(초, 1~60). 영상 게시물만 값이 있다. | 
**hidden** | **bool** | 대표 게시물 한도(3개)를 넘는 옛 게시물이면 true. 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다. | 
**id** | **String** |  | 
**instagramMediaId** | **String** | 인스타그램에서 가져왔으면 원본 게시물 ID. | 
**kind** | [**FeaturedPostKind**](FeaturedPostKind.md) |  | 
**mediaUrl** | **String** | 사진이나 영상 파일의 주소. | 
**photoUrl** | **String** | 카드에 보이는 그림. 썸네일이 있으면 썸네일, 없으면 사진. | 
**position** | **int** |  | 
**source_** | [**FeaturedPostSource**](FeaturedPostSource.md) |  | 
**sourceUrl** | **String** | 블로그에서 가져왔으면 원본 글 주소. 다른 출처는 null. | 
**underReview** | **bool** | 신고가 쌓여 숨겨진 게시물이면 true(hidden_at이 있음). 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다. 앱은 흐리게 \"확인 중인 콘텐츠예요.\"로 보여 준다. | 
**videoUrl** | **String** | 영상 게시물의 영상 파일 주소(portfolio 버킷). 사진 게시물과, 영상 파일을 보관하기 전에 저장한 인스타그램 영상은 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



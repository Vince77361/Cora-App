# cora_api.model.FeaturedPostInputDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**caption** | **Object** | 한 줄 설명. 사진첩·블로그 게시물은 필수. | [optional] 
**durationSec** | **int** | 영상 길이(초, 1~60). 사진첩 영상은 필수. | [optional] 
**id** | **String** | 내 대표 게시물의 ID. 이것만 보내면 기존 게시물을 그대로 두고 이 차례에 놓는다. | [optional] 
**instagramMediaId** | **Object** |  | [optional] 
**kind** | [**FeaturedPostKind**](FeaturedPostKind.md) |  | [optional] 
**mediaPath** | **String** | 올린 사진의 경로. 사진첩은 POST /uploads/photos(FEATURED_POST)가 준 경로, 인스타그램·블로그는 가져오기가 준 경로. 영상 게시물은 첫 화면 그림 경로이고, 비우면 thumbnailPath를 쓴다. | [optional] 
**source_** | [**FeaturedPostSource**](FeaturedPostSource.md) |  | [optional] 
**sourceUrl** | **Object** | 블로그 게시물의 글 주소(가져오기가 준 값). 본인 확인한 블로그의 글이어야 하고, 다른 출처는 비운다. | [optional] 
**thumbnailPath** | **Object** | 영상 게시물의 첫 화면 그림 경로(POST /uploads/photos의 FEATURED_POST 경로). 사진첩 영상은 필수. | [optional] 
**videoPath** | **Object** | 영상 파일의 경로. 사진첩 영상은 POST /uploads/featured-video가 준 경로(올리기를 마친 뒤), 인스타그램 영상은 가져오기가 준 경로. | [optional] 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



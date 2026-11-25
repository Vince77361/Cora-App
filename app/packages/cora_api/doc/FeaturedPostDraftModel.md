# cora_api.model.FeaturedPostDraftModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**caption** | **String** | 인스타그램 글의 첫 줄이나 블로그 글 제목(40자까지). | 
**instagramMediaId** | **String** | 원본 인스타그램 게시물 ID. 블로그에서 가져왔으면 null. | 
**kind** | [**FeaturedPostKind**](FeaturedPostKind.md) |  | 
**mediaPath** | **String** | 서버에 복사한 사진이나 영상 파일의 경로. | 
**photoUrl** | **String** | 카드에 보이는 그림의 주소(미리보기). | 
**source_** | [**FeaturedPostSource**](FeaturedPostSource.md) |  | 
**sourceUrl** | **String** | 블로그에서 가져왔으면 원본 글 주소(저장할 때 그대로 보낸다). 인스타그램은 null. | 
**thumbnailPath** | **String** | 영상의 첫 화면 그림 경로. 사진은 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



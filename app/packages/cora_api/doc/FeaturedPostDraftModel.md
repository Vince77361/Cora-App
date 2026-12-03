# cora_api.model.FeaturedPostDraftModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**caption** | **String** | 인스타그램 글의 첫 줄이나 블로그 글 제목(40자까지). | 
**durationSec** | **int** | 영상 길이(초). 인스타그램이 길이를 알려 주지 않으면 null. | 
**instagramMediaId** | **String** | 원본 인스타그램 게시물 ID. 블로그에서 가져왔으면 null. | 
**kind** | [**FeaturedPostKind**](FeaturedPostKind.md) |  | 
**mediaPath** | **String** | 서버에 복사한 사진의 경로. 영상 게시물은 영상의 첫 화면 그림 경로다(영상 파일은 videoPath). | 
**photoUrl** | **String** | 카드에 보이는 그림의 주소(미리보기). | 
**source_** | [**FeaturedPostSource**](FeaturedPostSource.md) |  | 
**sourceUrl** | **String** | 블로그에서 가져왔으면 원본 글 주소(저장할 때 그대로 보낸다). 인스타그램은 null. | 
**thumbnailPath** | **String** | 영상의 첫 화면 그림 경로. 사진은 null. | 
**videoPath** | **String** | 서버에 복사한 영상 파일의 경로(portfolio 버킷). 영상 게시물만 값이 있고 사진은 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



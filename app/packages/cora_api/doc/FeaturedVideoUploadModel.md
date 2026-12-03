# cora_api.model.FeaturedVideoUploadModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**endpoint** | **String** | 이 파일의 이어 올리기(TUS) 생성 주소(서버가 완성한 값). 여기에 POST하고 토큰을 x-signature 헤더로 보낸다. | 
**expiresAt** | [**DateTime**](DateTime.md) |  | 
**path** | **String** | 공개 버킷 portfolio 안의 경로(featured-videos/<내 ID>/<uuid>.mp4). 서버가 정한 값이다. 올린 뒤 대표 게시물 저장 요청의 videoPath에 담는다. | 
**token** | **String** | 업로드 서명 토큰. 2시간 유효. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



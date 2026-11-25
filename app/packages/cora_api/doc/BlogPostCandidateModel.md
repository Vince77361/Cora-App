# cora_api.model.BlogPostCandidateModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**imageUrls** | **List<String>** | 글 본문 속 사진 주소(네이버 블로그 사진 호스트만, 최대 10장). 미리 보기는 앱이 이 주소를 직접 연다. 사진이 없으면 빈 목록. | [default to const []]
**link** | **String** | 글 주소(`https://blog.naver.com/{아이디}/{글 번호}`). 가져오기 요청에 그대로 보낸다. | 
**publishedAt** | [**DateTime**](DateTime.md) | 발행 시각. RSS에 없거나 읽을 수 없으면 null. | 
**title** | **String** | 글 제목. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.CreatorPublicProfileModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**bio** | **String** |  | 
**blogUrl** | **String** | 네이버 블로그 바로가기. 서버가 블로그 아이디로 만든 https://m.blog.naver.com/{아이디}, 없으면 null. | 
**contentFocus** | **String** | 콘텐츠 분야(크리에이터가 쓴 글). | 
**creatorId** | **String** |  | 
**displayName** | **String** |  | 
**followers** | **int** | 연결한 인스타그램 계정의 팔로워 수(카드와 같은 값). 없으면 null. | 
**instagramHandle** | **String** | 인스타그램 아이디(카드와 같은 값). | 
**nationwide** | **bool** | 지역 상관없음. true면 시·도·구·군은 null. | 
**photoUrl** | **String** | 프로필 사진. 없으면 null. | 
**posts** | [**List<FeaturedPostModel>**](FeaturedPostModel.md) | 대표 게시물(0~3개, 차례대로). | [default to const []]
**regionSido** | **String** |  | 
**regionSigungu** | **String** |  | 
**tags** | **List<String>** | 협업 원칙의 꼬리표(카드와 같다). 협업 원칙이 없으면 빈 목록. | [default to const []]

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



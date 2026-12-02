# cora_api.model.CreatorProfileModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**availableFrom** | [**DateTime**](DateTime.md) | 작업을 다시 받을 수 있는 날(YYYY-MM-DD). 없으면 null. | 
**bio** | **String** |  | 
**cardHeadline** | **String** | 대표 게시물 1번의 한 줄. 대표 게시물이 없으면 null. | 
**cardPhotoUrl** | **String** | 대표 게시물 1번의 그림. 대표 게시물이 없으면 null. | 
**contentFocus** | **String** |  | 
**customTags** | **List<String>** | 내가 단 자유 꼬리표(최대 3개). 앞의 #은 없다. | [default to const []]
**displayName** | **String** |  | 
**feeBand** | [**FeeBand**](FeeBand.md) |  | 
**followers** | **int** | 연결한 계정의 팔로워 수. 연결이 없거나 읽지 못했으면 null. | 
**instagramConnected** | **bool** | 인스타그램 계정을 연결했으면 true. | 
**instagramHandle** | **String** |  | 
**nationwide** | **bool** | 지역 상관없음. true면 시·도·구·군은 null. | 
**naverBlogId** | **String** | 네이버 블로그 아이디. | 
**photoUrl** | **String** |  | 
**principleTags** | **List<String>** | 협업 원칙에서 저절로 생기는 꼬리표. 원칙이 없으면 빈 목록. | [default to const []]
**regionSido** | **String** | 전국(nationwide)이면 null. | 
**regionSigungu** | **String** |  | 
**userId** | **String** |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



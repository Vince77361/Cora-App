# cora_api.model.UpsertCreatorProfileDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**bio** | **String** |  | [optional] 
**cardHeadline** | **String** | 더는 읽지 않아요. 카드 첫 장은 대표 게시물(PUT /creators/me/featured-posts)의 1번이에요. | [optional] 
**cardPhotoPath** | **String** | 더는 읽지 않아요. 카드 첫 장은 대표 게시물(PUT /creators/me/featured-posts)의 1번이에요. | [optional] 
**contentFocus** | **String** |  | [optional] 
**displayName** | **String** |  | 
**instagramHandle** | **String** | 영문, 숫자, 점, 밑줄. 앞의 @ 하나는 떼고 저장한다. | [optional] 
**nationwide** | **bool** | 지역 상관없음. true면 regionSido·regionSigungu를 함께 보낼 수 없어요. | [optional] [default to false]
**naverBlogId** | **String** | 네이버 블로그 아이디(영소문자·숫자·-·_ 4~20자). | [optional] 
**photoPath** | **String** |  | [optional] 
**regionSido** | **String** | 시·도 고정 목록(SIDO_LIST) 중 하나. 전국(nationwide)이 아니면 필수예요. | [optional] 
**regionSigungu** | **String** |  | [optional] 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



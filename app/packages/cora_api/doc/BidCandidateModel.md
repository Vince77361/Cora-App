# cora_api.model.BidCandidateModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**contentFocus** | **String** |  | 
**coverKind** | [**FeaturedPostKind**](FeaturedPostKind.md) |  | 
**coverUrl** | **String** | 대표 게시물 1번의 그림 주소. | 
**creatorId** | **String** |  | 
**displayName** | **String** |  | 
**expectedViews** | [**ExpectedViewsModel**](ExpectedViewsModel.md) |  | 
**field** | [**IndustryCategory**](IndustryCategory.md) | 협업 원칙의 받고 싶은 분야 첫째. 없으면 null이고 앱은 contentFocus로 대신한다. | 
**followers** | **int** | 연결한 인스타그램 계정의 팔로워 수. 모르면 null. | 
**otherSido** | **String** | 크리에이터가 전국이 아니고 시·도가 광고주와 다르면 그 시·도. 아니면 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



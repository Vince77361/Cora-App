# cora_api.model.BlogPhotoImportModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**drafts** | [**List<FeaturedPostDraftModel>**](FeaturedPostDraftModel.md) | 복사한 사진의 대표 게시물 초안(source NAVER_BLOG). 저장은 PUT /creators/me/featured-posts. | [default to const []]
**failed** | [**List<BlogPhotoImportFailureModel>**](BlogPhotoImportFailureModel.md) |  | [default to const []]

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



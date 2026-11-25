# cora_api.model.ImportBlogPhotosDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**items** | [**List<BlogPhotoPickDto>**](BlogPhotoPickDto.md) | 가져올 사진(한 번에 1~3장). 대표 게시물 한도(3개)는 저장할 때 검사한다. | [default to const []]
**rightsConfirmed** | **bool** | \"내가 찍었거나 써도 되는 사진이에요\"를 체크했는지. true여야 가져온다. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.PlaceLinkCardModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **String** |  | 
**postUrl** | **String** | 이 줄을 만든 게시글 주소(글 보기). 근거 글이 없으면 빈 문자열. | 
**refAddress** | **String** | 글이 가리키는 장소 주소. 없으면 null(화면은 \"주소 없음\"). | 
**refName** | **String** | 글이 가리키는 장소 이름. | 
**status** | [**PlaceLinkCardStatus**](PlaceLinkCardStatus.md) |  | 
**storeName** | **String** | 내 가게 이름. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



# cora_api.model.BlogVerificationModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**blogId** | **String** | 확인할 네이버 블로그 아이디(프로필에 적은 값). | 
**code** | **String** | 블로그 소개글에 붙여 넣을 확인 코드. CORA- 뒤에 6자. | 
**verified** | **bool** | 본인 확인이 끝났으면 true. | 
**verifiedAt** | [**DateTime**](DateTime.md) | 확인된 시각. 확인 전이면 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



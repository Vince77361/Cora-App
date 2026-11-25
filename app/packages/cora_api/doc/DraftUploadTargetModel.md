# cora_api.model.DraftUploadTargetModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**endpoint** | **String** | 이 파일의 이어 올리기(TUS) 생성 주소(서버가 완성한 값). 여기에 POST하고 토큰을 x-signature 헤더로 보낸다. | 
**expiresAt** | [**DateTime**](DateTime.md) |  | 
**fileId** | **String** |  | 
**path** | **String** | 비공개 버킷 drafts 안의 경로. 서버가 정한 값이다. | 
**token** | **String** | 업로드 서명 토큰. 2시간 유효. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



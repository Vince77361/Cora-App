# cora_api.model.AppConfigModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**deliveryConfirmationEnabled** | **bool** | 납품 확인(링크 제출 뒤 사장님 확인) 기능이 켜져 있다. 꺼져 있으면 앱은 확인 상자와 확인 대기 글을 숨긴다. | 
**feeRates** | [**FeeRatesModel**](FeeRatesModel.md) |  | 
**notices** | [**NoticesModel**](NoticesModel.md) |  | 
**privacyVersion** | **String** | 개인정보 처리방침의 현재 버전 이름. /me/consents에 그대로 보낸다(다르면 409). | 
**requireAge14** | **bool** | 가입 때 만 14세 이상 확인을 받는다. 문서 주소는 서버가 내려 주지 않고 앱의 LEGAL_URL을 쓴다. | 
**reward** | [**RewardConfigModel**](RewardConfigModel.md) |  | 
**termsVersion** | **String** | 이용약관의 현재 버전 이름. /me/consents에 그대로 보낸다(다르면 409). | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



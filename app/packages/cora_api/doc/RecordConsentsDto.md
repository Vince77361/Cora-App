# cora_api.model.RecordConsentsDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**ageOver14** | **bool** | 만 14세 이상 확인. REQUIRE_AGE_14이고 아직 기록이 없으면 true여야 한다(아니면 400). 한 번 기록되면 다시 받지 않는다. | [optional] 
**privacyVersion** | **String** | 앱이 본 개인정보 처리방침 버전. 서버의 현재 버전과 다르면 409. | 
**termsVersion** | **String** | 앱이 본 이용약관 버전. 서버의 현재 버전과 다르면 409. | 
**via** | [**ConsentVia**](ConsentVia.md) | SIGN_IN_NOTICE(로그인 안내를 첫 동의로 기록) 또는 CONSENT_SCREEN(동의 화면에서 직접 체크). | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



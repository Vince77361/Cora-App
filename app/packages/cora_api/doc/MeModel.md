# cora_api.model.MeModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**ageConfirmationRequired** | **bool** | 만 14세 이상 확인을 지금 받아야 한다(REQUIRE_AGE_14이고 확인 기록이 없다). 한 번 확인하면 약관 버전이 바뀌어도 다시 묻지 않는다. | 
**consentReason** | [**ConsentReason**](ConsentReason.md) | consentRequired일 때의 까닭. FIRST는 동의 기록이 하나도 없는 첫 로그인(앱이 화면 없이 기록, 만 14세 확인만 화면), VERSION_CHANGED는 약관·방침 버전이 바뀐 경우(동의 화면). 아니면 null. | 
**consentRequired** | **bool** | 현재 버전의 이용약관·개인정보 처리방침(과 REQUIRE_AGE_14이면 만 14세 확인)에 아직 동의하지 않았다. true인 동안 서버는 /me·/me/consents·/config 말고는 403 CONSENT_REQUIRED로 막는다. | 
**id** | **String** |  | 
**role** | [**UserRole**](UserRole.md) |  | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



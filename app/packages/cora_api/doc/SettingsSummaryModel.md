# cora_api.model.SettingsSummaryModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**card** | [**SettingsCardModel**](SettingsCardModel.md) |  | 
**instagramHandle** | **String** | 연결된 인스타그램 아이디(@ 없이). 광고주와 미연결은 null. | 
**keepCount** | **int** | 보관함에 있는 상대 수. | 
**keepLabel** | **String** | 보관함 줄의 이름. 크리에이터는 광고주를, 광고주는 크리에이터를 가리킨다. | 
**notificationsOn** | **int** | 켜진 알림 스위치 수(끌 수 없는 필수 알림은 세지 않는다). | 
**payoutAccount** | [**SettingsPayoutAccountModel**](SettingsPayoutAccountModel.md) | 지급 계좌. 광고주와 미등록은 null. | 
**role** | **String** |  | 
**roleLabel** | **String** | `크리에이터` 또는 `광고주`. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



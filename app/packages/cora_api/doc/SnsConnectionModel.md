# cora_api.model.SnsConnectionModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**connectedAt** | [**DateTime**](DateTime.md) | 연결한 시각(ISO 8601). | 
**handle** | **String** | 연결된 계정 아이디(@ 없이). | 
**platform** | [**SnsConnectPlatform**](SnsConnectPlatform.md) |  | 
**status** | [**SnsConnectionState**](SnsConnectionState.md) | NEEDS_RECONNECT면 사용자가 다시 연결해야 한다. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



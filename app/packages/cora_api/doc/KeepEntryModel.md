# cora_api.model.KeepEntryModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**availableFrom** | [**DateTime**](DateTime.md) | 다음에 가능한 날(YYYY-MM-DD). | 
**canMakeGreeting** | **bool** | 재협업 메시지를 만들 수 있다. 대화방이 닫혔으면(차단 등) false. | 
**collaborationId** | **String** |  | 
**contextLabel** | **String** | 어떤 협업이었는지 한 줄(캠페인 한 줄, 가게 협업은 가게 이름). 상태 문구에는 쓰지 않는다. | 
**conversationId** | **String** | 그 협업의 대화방. | 
**counterpart** | [**KeepCounterpartModel**](KeepCounterpartModel.md) |  | 
**dropReason** | [**KeepDropReason**](KeepDropReason.md) | 무산 사유. 그만둔 본인의 줄에만 고른 사유가 있고 상대의 줄은 ENDED_BY_OTHER다. 완료한 협업이면 null. | 
**endedAt** | [**DateTime**](DateTime.md) |  | 
**hasContract** | **bool** | 체결된 계약이 있어 \"계약 보기\"를 열 수 있다. | 
**hasRetrospective** | **bool** | 내가 이 협업에 회고를 남겼다. | 
**hopeFee** | **int** | 희망 제작비(원). 1만 원 단위. | 
**id** | **String** |  | 
**kind** | [**KeepKind**](KeepKind.md) | COMPLETED: 완료한 협업, DROPPED: 무산된 상대. | 
**nextAction** | [**KeepNextActionModel**](KeepNextActionModel.md) | 줄에서 바로 할 수 있는 다음 걸음. 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null. | 
**wantAgain** | **bool** | 회고에서 고른 답. \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false, 회고가 없으면 null. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



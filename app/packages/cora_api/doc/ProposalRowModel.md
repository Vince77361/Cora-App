# cora_api.model.ProposalRowModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**collaborationId** | **String** | 합의해 만들어진 협업의 id. 합의 전이면 null. | 
**counter** | **bool** | 상대가 쓴 최신 판본이 번호 2 이상이면 true(역제안). | 
**counterpart** | [**ProposalCounterpartModel**](ProposalCounterpartModel.md) |  | 
**daysLeft** | **int** | 상대 대기(WAITING)일 때 남은 응답 기한(올림). 하루가 안 남았으면 0. 그 밖에는 null. | 
**endKind** | [**ProposalEndKind**](ProposalEndKind.md) | 끝난 제안(ENDED)의 갈래. AGREED: 합의 완료, ENDED: 사유를 골라 끝냄, EXPIRED: 기한이 지나 끝남. 그 밖에는 null. | 
**endReason** | [**OfferEndReason**](OfferEndReason.md) | 끝낸 쪽이 고른 사유. 사유 없이 끝났으면 null. | 
**format** | [**ContentFormat**](ContentFormat.md) |  | 
**group** | [**ProposalGroup**](ProposalGroup.md) | MY_TURN: 내가 응답할 차례. WAITING: 상대 대기. ENDED: 끝난 제안. | 
**initiatedBy** | [**OfferParty**](OfferParty.md) | 제안을 시작한 쪽. STORE: 사장님이 보낸 오퍼. CREATOR: 크리에이터가 가게 페이지에서 먼저 낸 제안(F6, 판본 1은 가게의 모집 조건이다). | 
**kind** | [**OfferKind**](OfferKind.md) | 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰. | 
**offerId** | **String** |  | 
**pieces** | **int** |  | 
**seenAt** | [**DateTime**](DateTime.md) | 받는 쪽이 최신 판본을 처음 본 시각(ISO 8601). seenByCounterpart가 false면 null. | 
**seenByCounterpart** | **bool** | 받는 쪽이 최신 판본을 봤으면 true(\"상대가 봤어요\"). 최신 판본을 쓴 쪽에게만 값이 있고, 받는 쪽에게는 늘 false다. 새 판본이 나오면 다시 false가 된다. | 
**version** | **int** | 최신 판본의 번호. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



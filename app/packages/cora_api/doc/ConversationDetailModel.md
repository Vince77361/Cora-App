# cora_api.model.ConversationDetailModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**blockedByMe** | **bool** | 내가 이 상대를 차단했으면 true. | 
**canSend** | **bool** | 지금 글을 보낼 수 있으면 true(방이 열려 있다). | 
**canSendContentCard** | **bool** | 크리에이터가 콘텐츠 카드를 보낼 수 있으면 true(카드가 있다). | 
**collaborationId** | **String** | 방의 협업. 협업 없이 오퍼만 가진 방(제안 단계)은 null. | 
**contextLabel** | **String** | 가게 이름. | 
**contractStatus** | [**ContractProgress**](ContractProgress.md) | NONE: 계약 동의 전, AWAITING_BRAND: 크리에이터가 동의해 브랜드 결제 대기, CONCLUDED: 체결. | 
**counterpart** | [**ConversationCounterpartModel**](ConversationCounterpartModel.md) |  | 
**id** | **String** |  | 
**kind** | [**CollaborationKind**](CollaborationKind.md) |  | 
**lastMessage** | [**ConversationLastMessageModel**](ConversationLastMessageModel.md) |  | 
**lastReadSeq** | **int** |  | 
**lastSeq** | **int** |  | 
**muted** | **bool** | 이 방의 알림을 꺼 두었으면 true. | 
**myRole** | [**CollaborationRole**](CollaborationRole.md) | 내 쪽. COMMISSIONER는 맡긴 쪽(사장님·브랜드), CREATOR는 크리에이터. | 
**offerHead** | [**ConversationOfferHeadModel**](ConversationOfferHeadModel.md) | 협업 없이 오퍼만 가진 방(제안 단계)의 머리. 협업이 붙은 방은 null. | 
**offerId** | **String** | 방의 가게 오퍼. 오퍼 없이 생긴 방은 null. | 
**requestedByMe** | **bool** | 내가 먼저 보낸 메시지 요청이면 true. | 
**section** | [**ConversationSection**](ConversationSection.md) | REQUEST: 내가 답해야 하는 메시지 요청(목록 맨 위에 모인다). 그 밖은 NORMAL. | 
**stage** | [**CollaborationStage**](CollaborationStage.md) |  | 
**stageLabel** | **String** | 이름 옆 꼬리. 협업 없이 오퍼만 가진 방(제안 단계)은 \"제안 중\", 그 밖은 null. | 
**status** | [**ConversationStatus**](ConversationStatus.md) |  | 
**storeTerms** | [**OfferTermsModel**](OfferTermsModel.md) | 가게 오퍼의 수락된 판본의 조건(사본). 협업 없는 오퍼 방은 null. | 
**unreadCount** | **int** | 내 읽은 번호 뒤에 상대나 안내로 온 메시지의 수. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



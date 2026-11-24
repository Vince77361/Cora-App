# cora_api.model.NewProposalTargetModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**campaignId** | **String** | 브랜드 쪽 제안에 채울 캠페인. 없으면 null. | 
**recipientId** | **String** | 받는 사람의 id: 크리에이터와 브랜드는 사용자, 가게는 가게의 id. | 
**recipientKind** | [**NewProposalRecipientKind**](NewProposalRecipientKind.md) |  | 
**screen** | [**NewProposalScreen**](NewProposalScreen.md) | F1: 제안 만들기, F6: 가게에 내 방식으로 제안, KEEP: 보관함에서 관심 보내기(크리에이터가 브랜드에게). | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



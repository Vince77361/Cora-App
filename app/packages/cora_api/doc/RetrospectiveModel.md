# cora_api.model.RetrospectiveModel

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**changePoints** | [**List<RetroChip>**](RetroChip.md) |  | [default to const []]
**collaborationId** | **String** |  | 
**counterpartName** | **String** | 상대 이름: 크리에이터에게는 가게나 브랜드 이름, 맡긴 쪽에게는 크리에이터의 활동 이름. | 
**goodPoints** | [**List<RetroChip>**](RetroChip.md) |  | [default to const []]
**newProposal** | [**NewProposalTargetModel**](NewProposalTargetModel.md) | \"새 제안 만들기\"가 열 곳. 보관함의 \"다음 걸음\"과 같은 규칙으로 정한다: 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null이다. | 
**nextAvailableFrom** | [**DateTime**](DateTime.md) |  | 
**nextHopeFee** | **int** |  | 
**updatedAt** | [**DateTime**](DateTime.md) |  | 
**wantAgain** | **bool** | \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



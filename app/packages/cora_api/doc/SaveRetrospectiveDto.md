# cora_api.model.SaveRetrospectiveDto

## Load the model package
```dart
import 'package:cora_api/api.dart';
```

## Properties
Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**changePoints** | [**List<RetroChip>**](RetroChip.md) | 다음엔 바꾸고 싶은 점. 내 역할의 \"바꾸고 싶은 점\" 항목만 고를 수 있다. | [default to const []]
**goodPoints** | [**List<RetroChip>**](RetroChip.md) | 잘 맞았던 점. 내 역할의 \"잘 맞았던 점\" 항목만 고를 수 있다. | [default to const []]
**nextAvailableFrom** | [**DateTime**](DateTime.md) | 다음에 가능한 날(YYYY-MM-DD). 한국 날짜로 오늘 이후여야 한다. 이미 저장돼 있는 값과 같으면 지난 날짜여도 그대로 둘 수 있다. | [optional] 
**nextHopeFee** | **int** | 다음 희망 제작비(원). 1만 원 단위. | [optional] 
**wantAgain** | **bool** | \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false. 두 버튼이 각각 회고를 저장한다. | 

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)



//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

import 'package:cora_api/api.dart';
import 'package:test/test.dart';

/// tests for DeliveryApi
void main() {
  // final instance = DeliveryApi();

  group('tests for DeliveryApi', () {
    // 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠를 확인한다(\"납품 확인\"). 제공 혜택만 오퍼는 이때 끝나고, 돈이 있는 오퍼는 측정·정산 일정대로 지급된다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약이거나 확인할 수 없는 상태면 409.
    //
    //Future<CollaborationModel> confirmDelivery(String id) async
    test('test confirmDelivery', () async {
      // TODO
    });

    // 맡긴 쪽(가게 오퍼의 사장님)이 올라온 콘텐츠에 이의한다(\"문제가 있어요\"). 확인 기한 안에 한 번만 할 수 있고, 협업이 멈추며 운영팀이 확인한다. 남의 협업은 404, 크리에이터는 403, 브랜드 계약·기한이 지난 뒤·이미 확인하거나 이의한 뒤·멈춘 상태면 409.
    //
    //Future<CollaborationModel> disputeDelivery(String id, DisputeDeliveryDto disputeDeliveryDto) async
    test('test disputeDelivery', () async {
      // TODO
    });
  });
}

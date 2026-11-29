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

/// tests for DiscoveryApi
void main() {
  // final instance = DiscoveryApi();

  group('tests for DiscoveryApi', () {
    // 사장님 저장함: tab=saved는 내가 저장한 크리에이터, tab=sent는 내가 하트를 보낸 크리에이터(서로 관심 표지 포함). 가게 계정만 쓴다. 보낸 제안은 GET /offers/proposals를 쓴다.
    //
    //Future<List<StoreInterestCardModel>> listStoreInterests({ StoreInterestTab tab }) async
    test('test listStoreInterests', () async {
      // TODO
    });

    // 하트(LIKE)·넘김(PASS)·저장(HOLD)을 저장한다. 사장님만 크리에이터에게(campaign 없음) 결정하며 협업을 만들지 않는다. 크리에이터의 가게 넘김은 PUT /discovery/store-passes/{storeId}를 쓴다.
    //
    //Future<DecisionResultModel> putDecision(PutDecisionDto putDecisionDto) async
    test('test putDecision', () async {
      // TODO
    });

    // 넘긴 카드에 이유를 남긴다. 이유 없이 넘기는 것은 이 호출을 하지 않는 것이다.
    //
    //Future putPassReason(PassReasonDto passReasonDto) async
    test('test putPassReason', () async {
      // TODO
    });

    // 가게 카드를 넘긴다(가게 카드의 하트는 지원 API로 보낸다).
    //
    //Future putStorePass(String storeId) async
    test('test putStorePass', () async {
      // TODO
    });

    // 오늘(한국 날짜) 내가 가장 나중에 한 결정을 지운다. 오늘 한 결정이 없으면 본문 없이 200이다. 서로 관심이 된 결정(사장님은 하트를 보낸 크리에이터가 그 가게에 지원해 있을 때)은 409다.
    //
    //Future<UndoneDecisionModel> undoLastDecision() async
    test('test undoLastDecision', () async {
      // TODO
    });
  });
}

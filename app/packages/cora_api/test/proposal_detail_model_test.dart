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

// tests for ProposalDetailModel
void main() {
  // final instance = ProposalDetailModel();

  group('test ProposalDetailModel', () {
    // 앞 판본과 달라진 항목(FORMAT, VOUCHER, FIXED_CASH, VIEW_PAY, USAGE_RIGHTS, DELIVERY_DUE_DATE, IDEA, PRINCIPLES, SERIES). 화면이 보여 주는 순서다.
    // List<String> changed (default value: const [])
    test('to test the property `changed`', () async {
      // TODO
    });

    // String collaborationId
    test('to test the property `collaborationId`', () async {
      // TODO
    });

    // 상대. 사장님에게는 크리에이터, 크리에이터에게는 가게의 사장님이다(이름과 사진은 가게의 것).
    // ProposalPersonModel counterpart
    test('to test the property `counterpart`', () async {
      // TODO
    });

    // ProposalEndKind endKind
    test('to test the property `endKind`', () async {
      // TODO
    });

    // OfferEndReason endReason
    test('to test the property `endReason`', () async {
      // TODO
    });

    // 응답 기한(ISO 8601).
    // DateTime expiresAt
    test('to test the property `expiresAt`', () async {
      // TODO
    });

    // 결제 때 더해지는 수수료율(%).
    // int feeRate
    test('to test the property `feeRate`', () async {
      // TODO
    });

    // ProposalGroup group
    test('to test the property `group`', () async {
      // TODO
    });

    // 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(새 판본을 받지 않는다, 수수료율은 입찰 수수료율).
    // OfferKind kind
    test('to test the property `kind`', () async {
      // TODO
    });

    // OfferVersionModel latest
    test('to test the property `latest`', () async {
      // TODO
    });

    // 이 제안에서 나는 어느 쪽인가.
    // OfferParty myParty
    test('to test the property `myParty`', () async {
      // TODO
    });

    // 답을 기다리는 제안이고 조회수 수당이 켜져 있는데 크리에이터가 인스타그램을 연동하지 않았으면 true.
    // bool needsInstagram
    test('to test the property `needsInstagram`', () async {
      // TODO
    });

    // String offerId
    test('to test the property `offerId`', () async {
      // TODO
    });

    // 바로 앞 판본. 첫 판본이면 null.
    // OfferVersionModel previous
    test('to test the property `previous`', () async {
      // TODO
    });

    // 이 오퍼를 수락하려면 연결해야 하는 계정. 기다리는 중(WAITING)이 아니면 null.
    // RequiredConnection requiredConnection
    test('to test the property `requiredConnection`', () async {
      // TODO
    });

    // 받는 쪽이 최신 판본을 처음 본 시각(ISO 8601). seenByCounterpart가 false면 null.
    // DateTime seenAt
    test('to test the property `seenAt`', () async {
      // TODO
    });

    // 받는 쪽이 최신 판본을 봤으면 true(\"상대가 봤어요\"). 최신 판본을 쓴 쪽에게만 값이 있고, 받는 쪽에게는 늘 false다. 새 판본이 나오면 다시 false가 된다.
    // bool seenByCounterpart
    test('to test the property `seenByCounterpart`', () async {
      // TODO
    });

    // 내가 보는 상태. 크리에이터가 방금 거절해 되돌릴 수 있는 동안 사장님에게는 WAITING이다.
    // OfferView status
    test('to test the property `status`', () async {
      // TODO
    });

    // ProposalStoreModel store
    test('to test the property `store`', () async {
      // TODO
    });
  });
}

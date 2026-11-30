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

// tests for SentOfferModel
void main() {
  // final instance = SentOfferModel();

  group('test SentOfferModel', () {
    // 빠른 입찰의 금액(원, 조회수 수당 상한과 같다). 보통 오퍼면 null.
    // int bidAmount
    test('to test the property `bidAmount`', () async {
      // TODO
    });

    // 수락돼 만들어진 협업의 id. 수락 전이면 null.
    // String collaborationId
    test('to test the property `collaborationId`', () async {
      // TODO
    });

    // CreatorSummaryModel creator
    test('to test the property `creator`', () async {
      // TODO
    });

    // String id
    test('to test the property `id`', () async {
      // TODO
    });

    // 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(응답 기한 2일, 새 판본을 받지 않는다).
    // OfferKind kind
    test('to test the property `kind`', () async {
      // TODO
    });

    // 사장님이 응답할 차례이면 true. 답을 기다리는 오퍼에만 해당한다.
    // bool myTurn
    test('to test the property `myTurn`', () async {
      // TODO
    });

    // 수락됐고 아직 결제 기한 전일 때 남은 날(올림). 아니면 null.
    // int paymentDaysLeft
    test('to test the property `paymentDaysLeft`', () async {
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

    // 보낸 시각(ISO 8601).
    // DateTime sentAt
    test('to test the property `sentAt`', () async {
      // TODO
    });

    // OfferTermsModel terms
    test('to test the property `terms`', () async {
      // TODO
    });

    // 최신 판본의 번호. 수락은 이 번호와 함께 보낸다.
    // int version
    test('to test the property `version`', () async {
      // TODO
    });

    // 사장님에게 보이는 상태. 거절은 30초가 지나야 DECLINED로 보이고 그전에는 WAITING이다.
    // OfferView view
    test('to test the property `view`', () async {
      // TODO
    });
  });
}

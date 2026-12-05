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

// tests for ReceivedOfferModel
void main() {
  // final instance = ReceivedOfferModel();

  group('test ReceivedOfferModel', () {
    // String bestShootingTime
    test('to test the property `bestShootingTime`', () async {
      // TODO
    });

    // 방금 거절해 30초 안에 되돌릴 수 있으면 true.
    // bool canUndoDecline
    test('to test the property `canUndoDecline`', () async {
      // TODO
    });

    // 수락돼 만들어진 협업의 id. 수락 전이면 null.
    // String collaborationId
    test('to test the property `collaborationId`', () async {
      // TODO
    });

    // 최신 판본의 합의 납품일(한국 날짜, YYYY-MM-DD). 비어 있으면 결제 후 14일이라 null이다.
    // String deliveryDueDate
    test('to test the property `deliveryDueDate`', () async {
      // TODO
    });

    // String id
    test('to test the property `id`', () async {
      // TODO
    });

    // 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(응답 기한 2일, 조건을 바꿀 수 없어 수락·거절만 한다).
    // OfferKind kind
    test('to test the property `kind`', () async {
      // TODO
    });

    // 크리에이터가 응답할 차례이면 true. 답을 기다리는 오퍼에만 해당한다.
    // bool myTurn
    test('to test the property `myTurn`', () async {
      // TODO
    });

    // 릴스·카드뉴스의 조회수 보상을 받으려면 인스타그램 연동이 필요한데 아직 연동하지 않았으면 true. true인 오퍼는 수락할 수 없다. 기다리는 중(WAITING)이 아닌 오퍼는 항상 false.
    // bool needsInstagram
    test('to test the property `needsInstagram`', () async {
      // TODO
    });

    // 도착한 시각(ISO 8601).
    // DateTime receivedAt
    test('to test the property `receivedAt`', () async {
      // TODO
    });

    // 이 오퍼를 수락하려면 연결해야 하는 계정. 기다리는 중(WAITING)이 아니면 null.
    // RequiredConnection requiredConnection
    test('to test the property `requiredConnection`', () async {
      // TODO
    });

    // 가장 새 판본의 응답 기한(ISO 8601). 이 시각이 지나면 만료된다. 입찰은 받은 때부터 2일, 보통 오퍼는 7일이다.
    // DateTime respondDueAt
    test('to test the property `respondDueAt`', () async {
      // TODO
    });

    // StoreSummaryModel store
    test('to test the property `store`', () async {
      // TODO
    });

    // String storeIntro
    test('to test the property `storeIntro`', () async {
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

    // 크리에이터에게 보이는 상태. 거절은 바로 DECLINED로 보인다.
    // OfferView view
    test('to test the property `view`', () async {
      // TODO
    });
  });
}

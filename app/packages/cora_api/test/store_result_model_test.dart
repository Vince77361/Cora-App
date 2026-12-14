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

// tests for StoreResultModel
void main() {
  // final instance = StoreResultModel();

  group('test StoreResultModel', () {
    // 수당을 센 단위. VIEW: 조회수, CLICK: 블로그 추적 링크 클릭. views가 이 단위의 횟수다.
    // CountUnit countUnit
    test('to test the property `countUnit`', () async {
      // TODO
    });

    // StoreResultCreatorModel creator
    test('to test the property `creator`', () async {
      // TODO
    });

    // 고정 현금(원). 없으면 0.
    // int fixedCash
    test('to test the property `fixedCash`', () async {
      // TODO
    });

    // 고정 현금만 있던 협업이면 true. 조회수를 세지 않아 조회수와 비교 상자가 없다.
    // bool fixedCashOnly
    test('to test the property `fixedCashOnly`', () async {
      // TODO
    });

    // ContentFormat format
    test('to test the property `format`', () async {
      // TODO
    });

    // 평소 대비 배수를 10배 한 정수(31 = 3.1배, 소수 첫째 자리까지 내림). 평소 조회수가 없으면 null.
    // int multiplierTenths
    test('to test the property `multiplierTenths`', () async {
      // TODO
    });

    // 크리에이터 지급액(원).
    // int payout
    test('to test the property `payout`', () async {
      // TODO
    });

    // 크리에이터가 낸 게시 링크.
    // String postUrl
    test('to test the property `postUrl`', () async {
      // TODO
    });

    // 크리에이터가 게시 링크를 낸 시각(ISO 8601).
    // DateTime postedAt
    test('to test the property `postedAt`', () async {
      // TODO
    });

    // 사장님께 환불한 금액(원).
    // int refund
    test('to test the property `refund`', () async {
      // TODO
    });

    // 가게 인스타그램 계정의 평소 조회수. 링크가 없거나 읽지 못했으면 null이고, 그러면 비교 상자를 숨긴다.
    // int usualViews
    test('to test the property `usualViews`', () async {
      // TODO
    });

    // 정산에 쓴 최종 횟수(countUnit이 CLICK이면 클릭 수). 세지 않은 협업은 null.
    // int views
    test('to test the property `views`', () async {
      // TODO
    });

    // 유튜브 정책에 따라 정산 확정 30일 뒤 숫자를 지웠으면 true. views가 null인 이유가 \"보관 기간이 지나 숫자를 지웠어요\"라는 뜻이다. 지급액·환급액은 그대로다.
    // bool viewsPurged
    test('to test the property `viewsPurged`', () async {
      // TODO
    });
  });
}

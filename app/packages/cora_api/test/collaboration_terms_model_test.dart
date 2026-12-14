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

// tests for CollaborationTermsModel
void main() {
  // final instance = CollaborationTermsModel();

  group('test CollaborationTermsModel', () {
    // 수당을 무엇으로 세는가. VIEW: 조회수(단가는 1,000회당 원), CLICK: 블로그 추적 링크 클릭(단가는 1클릭당 원). 형식이 정한다.
    // CountUnit countUnit
    test('to test the property `countUnit`', () async {
      // TODO
    });

    // 합의한 납품일(한국 시간 YYYY-MM-DD, 그날 끝까지 링크를 제출한다). 날짜 없이 합의했거나 옛 협업이면 null이고 결제 뒤 14일이다.
    // String deliveryDueDate
    test('to test the property `deliveryDueDate`', () async {
      // TODO
    });

    // 고정 현금(원). 없으면 0.
    // int fixedCash
    test('to test the property `fixedCash`', () async {
      // TODO
    });

    // ContentFormat format
    test('to test the property `format`', () async {
      // TODO
    });

    // 최대 현금 부담. 고정 현금 + 조회수 수당 상한이다.
    // int maxCashBurden
    test('to test the property `maxCashBurden`', () async {
      // TODO
    });

    // 수당(조회수 또는 클릭) 상한(원). countUnit과 상관없이 같은 뜻이다. 수당이 없으면 null.
    // int perViewCap
    test('to test the property `perViewCap`', () async {
      // TODO
    });

    // 콘텐츠 편 수. 오퍼는 지금 한 편이다.
    // int pieces
    test('to test the property `pieces`', () async {
      // TODO
    });

    // SettlementMethod settlementMethod
    test('to test the property `settlementMethod`', () async {
      // TODO
    });

    // UsageRights usageRights
    test('to test the property `usageRights`', () async {
      // TODO
    });

    // 수당 단가. countUnit이 VIEW면 1,000회당 원, CLICK이면 1클릭당 원이다. 수당이 없으면 null.
    // int viewRatePerThousand
    test('to test the property `viewRatePerThousand`', () async {
      // TODO
    });

    // String voucherName
    test('to test the property `voucherName`', () async {
      // TODO
    });

    // int voucherPeople
    test('to test the property `voucherPeople`', () async {
      // TODO
    });

    // int voucherValue
    test('to test the property `voucherValue`', () async {
      // TODO
    });
  });
}

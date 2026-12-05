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

// tests for MeModel
void main() {
  // final instance = MeModel();

  group('test MeModel', () {
    // 만 14세 이상 확인을 지금 받아야 한다(REQUIRE_AGE_14이고 확인 기록이 없다). 한 번 확인하면 약관 버전이 바뀌어도 다시 묻지 않는다.
    // bool ageConfirmationRequired
    test('to test the property `ageConfirmationRequired`', () async {
      // TODO
    });

    // consentRequired일 때의 까닭. FIRST는 동의 기록이 하나도 없는 첫 로그인(앱이 화면 없이 기록, 만 14세 확인만 화면), VERSION_CHANGED는 약관·방침 버전이 바뀐 경우(동의 화면). 아니면 null.
    // ConsentReason consentReason
    test('to test the property `consentReason`', () async {
      // TODO
    });

    // 현재 버전의 이용약관·개인정보 처리방침(과 REQUIRE_AGE_14이면 만 14세 확인)에 아직 동의하지 않았다. true인 동안 서버는 /me·/me/consents·/config 말고는 403 CONSENT_REQUIRED로 막는다.
    // bool consentRequired
    test('to test the property `consentRequired`', () async {
      // TODO
    });

    // String id
    test('to test the property `id`', () async {
      // TODO
    });

    // UserRole role
    test('to test the property `role`', () async {
      // TODO
    });
  });
}

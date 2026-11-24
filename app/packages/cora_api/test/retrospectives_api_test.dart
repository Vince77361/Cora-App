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

/// tests for RetrospectivesApi
void main() {
  // final instance = RetrospectivesApi();

  group('tests for RetrospectivesApi', () {
    // 내가 쓴 회고(나만 보는 기록). 아직 쓰지 않았거나, 당사자가 아니거나, 상대의 것만 있으면 404.
    //
    //Future<RetrospectiveModel> getMyRetrospective(String id) async
    test('test getMyRetrospective', () async {
      // TODO
    });

    // 내 회고를 저장하거나 고친다(당사자만, 정산이 끝난 협업만 — 아니면 409). 내 역할의 항목이 아니면 400. 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 응답의 newProposal이 \"새 제안 만들기\"가 열 곳이다.
    //
    //Future<RetrospectiveModel> saveMyRetrospective(String id, SaveRetrospectiveDto saveRetrospectiveDto) async
    test('test saveMyRetrospective', () async {
      // TODO
    });
  });
}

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

// tests for KeepEntryModel
void main() {
  // final instance = KeepEntryModel();

  group('test KeepEntryModel', () {
    // 다음에 가능한 날(YYYY-MM-DD).
    // DateTime availableFrom
    test('to test the property `availableFrom`', () async {
      // TODO
    });

    // 재협업 메시지를 만들 수 있다. 대화방이 닫혔으면(차단 등) false.
    // bool canMakeGreeting
    test('to test the property `canMakeGreeting`', () async {
      // TODO
    });

    // String collaborationId
    test('to test the property `collaborationId`', () async {
      // TODO
    });

    // 어떤 협업이었는지 한 줄(캠페인 한 줄, 가게 협업은 가게 이름). 상태 문구에는 쓰지 않는다.
    // String contextLabel
    test('to test the property `contextLabel`', () async {
      // TODO
    });

    // 그 협업의 대화방.
    // String conversationId
    test('to test the property `conversationId`', () async {
      // TODO
    });

    // KeepCounterpartModel counterpart
    test('to test the property `counterpart`', () async {
      // TODO
    });

    // 무산 사유. 그만둔 본인의 줄에만 고른 사유가 있고 상대의 줄은 ENDED_BY_OTHER다. 완료한 협업이면 null.
    // KeepDropReason dropReason
    test('to test the property `dropReason`', () async {
      // TODO
    });

    // DateTime endedAt
    test('to test the property `endedAt`', () async {
      // TODO
    });

    // 체결된 계약이 있어 \"계약 보기\"를 열 수 있다.
    // bool hasContract
    test('to test the property `hasContract`', () async {
      // TODO
    });

    // 내가 이 협업에 회고를 남겼다.
    // bool hasRetrospective
    test('to test the property `hasRetrospective`', () async {
      // TODO
    });

    // 희망 제작비(원). 1만 원 단위.
    // int hopeFee
    test('to test the property `hopeFee`', () async {
      // TODO
    });

    // String id
    test('to test the property `id`', () async {
      // TODO
    });

    // COMPLETED: 완료한 협업, DROPPED: 무산된 상대.
    // KeepKind kind
    test('to test the property `kind`', () async {
      // TODO
    });

    // 줄에서 바로 할 수 있는 다음 걸음. 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null.
    // KeepNextActionModel nextAction
    test('to test the property `nextAction`', () async {
      // TODO
    });

    // 회고에서 고른 답. \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false, 회고가 없으면 null.
    // bool wantAgain
    test('to test the property `wantAgain`', () async {
      // TODO
    });
  });
}

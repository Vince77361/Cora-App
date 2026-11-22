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

// tests for ProductionGuideModel
void main() {
  // final instance = ProductionGuideModel();

  group('test ProductionGuideModel', () {
    // \"브랜드가 정해요\" 열.
    // List<String> brandDecides (default value: const [])
    test('to test the property `brandDecides`', () async {
      // TODO
    });

    // 지금 나만 보는 초안 저장과 검토 요청을 할 수 있다.
    // bool canEdit
    test('to test the property `canEdit`', () async {
      // TODO
    });

    // 브랜드가 지금 방향 수정을 요청할 수 있다.
    // bool canRequestRevision
    test('to test the property `canRequestRevision`', () async {
      // TODO
    });

    // String collaborationId
    test('to test the property `collaborationId`', () async {
      // TODO
    });

    // \"내가 정해요\" 열.
    // List<String> creatorDecides (default value: const [])
    test('to test the property `creatorDecides`', () async {
      // TODO
    });

    // 나만 보는 초안을 마지막으로 저장한 시각. 브랜드에게는 늘 null.
    // DateTime draftSavedAt
    test('to test the property `draftSavedAt`', () async {
      // TODO
    });

    // 작업본이 브랜드에게 보낸 사본과 다르다(보낸 적이 없으면 장면이 있는 한 true). 브랜드에게는 늘 false.
    // bool hasUnsharedChanges
    test('to test the property `hasUnsharedChanges`', () async {
      // TODO
    });

    // 내 쪽. COMMISSIONER는 맡긴 쪽(브랜드), CREATOR는 크리에이터.
    // CollaborationRole myRole
    test('to test the property `myRole`', () async {
      // TODO
    });

    // 브랜드가 방향 수정을 요청한 적이 있다.
    // bool revisionRequested
    test('to test the property `revisionRequested`', () async {
      // TODO
    });

    // 장면 흐름 제안. 크리에이터에게는 작업본, 브랜드에게는 검토 요청으로 보낸 사본(요청 전이면 빈 배열).
    // List<String> scenes (default value: const [])
    test('to test the property `scenes`', () async {
      // TODO
    });

    // 브랜드에 검토 요청한 시각. 요청 전이면 null.
    // DateTime sharedAt
    test('to test the property `sharedAt`', () async {
      // TODO
    });

    // 합의 버전. 계약에 묶인 조건 판본 번호라 계약 뒤에는 바뀌지 않는다.
    // int termsVersion
    test('to test the property `termsVersion`', () async {
      // TODO
    });

    // 그 판본의 콘텐츠 제목.
    // String title
    test('to test the property `title`', () async {
      // TODO
    });
  });
}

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

/// tests for CollaborationDraftsApi
void main() {
  // final instance = CollaborationDraftsApi();

  group('tests for CollaborationDraftsApi', () {
    // 수정을 한 번 더 허용한다(브랜드만). 검토 중이고 허용한 횟수를 다 썼을 때만이고, 아니면 409. 크리에이터에게 알림이 간다.
    //
    //Future<DraftOverviewModel> allowExtraDraftRevision(String id) async
    test('test allowExtraDraftRevision', () async {
      // TODO
    });

    // 새 초안 판본을 만들고 파일마다 이어 올리기 토큰을 발급한다(크리에이터만). 올라가는 중인 판본이 있으면 버리고 새로 시작한다. 기획 방향을 검토 요청하기 전, 승인 뒤, 방향 수정 요청 중, 허용 횟수를 다 쓴 때는 409.
    //
    //Future<DraftUploadModel> createDraftVersion(String id, CreateDraftVersionDto createDraftVersionDto) async
    test('test createDraftVersion', () async {
      // TODO
    });

    // 초안 올리기와 판본 목록(당사자만, 브랜드 계약만). 올라가는 중인 판본은 크리에이터에게만 보인다.
    //
    //Future<DraftOverviewModel> getDraftOverview(String id) async
    test('test getDraftOverview', () async {
      // TODO
    });
  });
}

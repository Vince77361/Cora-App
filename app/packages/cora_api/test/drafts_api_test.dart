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

/// tests for DraftsApi
void main() {
  // final instance = DraftsApi();

  group('tests for DraftsApi', () {
    // 올라가는 중인 판본을 버린다(크리에이터만). 파일도 지운다. 이미 제출했으면 409.
    //
    //Future abandonDraftVersion(String draftId) async
    test('test abandonDraftVersion', () async {
      // TODO
    });

    // 초안 제출을 마친다(크리에이터만). 저장소의 실제 파일이 선언과 다르거나 없으면 409. 한 번만 성공하고, 첫 판본이면 GUIDED에서 REVIEWING으로 올라간다. 브랜드에게 알림이 간다.
    //
    //Future<DraftVersionModel> completeDraftVersion(String draftId) async
    test('test completeDraftVersion', () async {
      // TODO
    });

    // 초안 판본과 파일 읽기 주소(당사자만, 제출된 판본만). 주소는 1시간짜리 서명 주소이고 당사자가 아니면 404라 주소를 만들지 않는다. 파일이 정리된 판본은 주소가 null이고 파일 번호는 남는다.
    //
    //Future<DraftVersionModel> getDraftVersion(String draftId) async
    test('test getDraftVersion', () async {
      // TODO
    });

    // 이어 올리기 토큰을 다시 발급한다(크리에이터만, 올라가는 중인 판본만). 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 쓴다.
    //
    //Future<DraftUploadModel> reissueDraftUploadTokens(String draftId) async
    test('test reissueDraftUploadTokens', () async {
      // TODO
    });
  });
}

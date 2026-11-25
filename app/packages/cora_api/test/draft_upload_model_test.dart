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

// tests for DraftUploadModel
void main() {
  // final instance = DraftUploadModel();

  group('test DraftUploadModel', () {
    // String draftId
    test('to test the property `draftId`', () async {
      // TODO
    });

    // 토큰을 다시 받을 때 저장소가 선언한 크기·형식 그대로 가진 파일의 id. 이 파일은 다시 올리지 않고 제출(complete)만 하면 된다. 새 판본에서는 늘 빈 목록이다.
    // List<String> uploadedFileIds (default value: const [])
    test('to test the property `uploadedFileIds`', () async {
      // TODO
    });

    // 아직 올릴 파일마다 하나. 편 순서, 편 안의 순서대로다. 새 판본에서는 모든 파일이고, 토큰을 다시 받을 때는 이미 다 올라간 파일을 뺀다.
    // List<DraftUploadTargetModel> uploads (default value: const [])
    test('to test the property `uploads`', () async {
      // TODO
    });

    // 초안 판본 번호.
    // int version
    test('to test the property `version`', () async {
      // TODO
    });
  });
}

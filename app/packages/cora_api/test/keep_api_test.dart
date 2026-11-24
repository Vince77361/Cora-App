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

/// tests for KeepApi
void main() {
  // final instance = KeepApi();

  group('tests for KeepApi', () {
    // 재협업 인사 글을 만든다. 글만 돌려주고 메시지는 보내지 않는다(대화방 입력란에 넣고 보내기는 본인이 누른다). 대화방이 닫혔으면 409, 하루(한국 날짜) 10번을 넘으면 429, 글을 만들지 못하면 409.
    //
    //Future<ReconnectGreetingModel> createReconnectGreeting(String id) async
    test('test createReconnectGreeting', () async {
      // TODO
    });

    // 내 보관함(끝난 협업). 내 줄만, 끝난 지 최근인 것부터. tab으로 전체·완료한 협업·무산된 상대를 거른다.
    //
    //Future<List<KeepEntryModel>> listKeepEntries({ KeepEntriesTab tab }) async
    test('test listKeepEntries', () async {
      // TODO
    });

    // 내 보관함 줄의 다음에 가능한 날과 희망 제작비를 고친다(완료한 줄도 된다). 남의 줄은 404.
    //
    //Future<KeepEntryModel> updateKeepEntry(String id, UpdateKeepEntryDto updateKeepEntryDto) async
    test('test updateKeepEntry', () async {
      // TODO
    });
  });
}

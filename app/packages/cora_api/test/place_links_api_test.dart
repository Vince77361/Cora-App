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

/// tests for PlaceLinksApi
void main() {
  // final instance = PlaceLinksApi();

  group('tests for PlaceLinksApi', () {
    // \"맞아요\". 같은 답을 다시 보내면 200, 반대 답이면 409, 그 사이 다른 가게가 연결했으면 409.
    //
    //Future<PlaceLinkCardModel> confirmMyPlaceLink(String id) async
    test('test confirmMyPlaceLink', () async {
      // TODO
    });

    // \"이 가게가 맞나요?\" 확인을 기다리는 카드(최신순 최대 20개).
    //
    //Future<PendingPlaceLinksModel> listMyPendingPlaceLinks() async
    test('test listMyPendingPlaceLinks', () async {
      // TODO
    });

    // \"아니에요\". 같은 답을 다시 보내면 200, 반대 답이면 409.
    //
    //Future<PlaceLinkCardModel> rejectMyPlaceLink(String id) async
    test('test rejectMyPlaceLink', () async {
      // TODO
    });

    // 잘못 붙은 글을 뗀다. 점수 자동·확인 카드로 붙은 줄만 받고, 지도 링크·운영자 줄은 409다.
    //
    //Future<PlaceLinkCardModel> unlinkMyPlaceLink(String id) async
    test('test unlinkMyPlaceLink', () async {
      // TODO
    });
  });
}

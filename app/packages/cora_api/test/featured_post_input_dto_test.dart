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

// tests for FeaturedPostInputDto
void main() {
  // final instance = FeaturedPostInputDto();

  group('test FeaturedPostInputDto', () {
    // 한 줄 설명. 사진첩·블로그 게시물은 필수.
    // Object caption
    test('to test the property `caption`', () async {
      // TODO
    });

    // 영상 길이(초, 1~60). 사진첩 영상은 필수.
    // int durationSec
    test('to test the property `durationSec`', () async {
      // TODO
    });

    // 내 대표 게시물의 ID. 이것만 보내면 기존 게시물을 그대로 두고 이 차례에 놓는다.
    // String id
    test('to test the property `id`', () async {
      // TODO
    });

    // Object instagramMediaId
    test('to test the property `instagramMediaId`', () async {
      // TODO
    });

    // FeaturedPostKind kind
    test('to test the property `kind`', () async {
      // TODO
    });

    // 올린 사진의 경로. 사진첩은 POST /uploads/photos(FEATURED_POST)가 준 경로, 인스타그램·블로그는 가져오기가 준 경로. 영상 게시물은 첫 화면 그림 경로이고, 비우면 thumbnailPath를 쓴다.
    // String mediaPath
    test('to test the property `mediaPath`', () async {
      // TODO
    });

    // FeaturedPostSource source_
    test('to test the property `source_`', () async {
      // TODO
    });

    // 블로그 게시물의 글 주소(가져오기가 준 값). 본인 확인한 블로그의 글이어야 하고, 다른 출처는 비운다.
    // Object sourceUrl
    test('to test the property `sourceUrl`', () async {
      // TODO
    });

    // 영상 게시물의 첫 화면 그림 경로(POST /uploads/photos의 FEATURED_POST 경로). 사진첩 영상은 필수.
    // Object thumbnailPath
    test('to test the property `thumbnailPath`', () async {
      // TODO
    });

    // 영상 파일의 경로. 사진첩 영상은 POST /uploads/featured-video가 준 경로(올리기를 마친 뒤), 인스타그램 영상은 가져오기가 준 경로.
    // Object videoPath
    test('to test the property `videoPath`', () async {
      // TODO
    });
  });
}

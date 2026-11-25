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

/// tests for BlogImportApi
void main() {
  // final instance = BlogImportApi();

  group('tests for BlogImportApi', () {
    // 블로그 RSS의 소개글(채널 설명)에서 코드를 찾는다. 못 찾으면 200에 verified: false
    //
    //Future<BlogVerificationModel> checkBlogVerification() async
    test('test checkBlogVerification', () async {
      // TODO
    });

    // 고른 사진만 서버로 복사하고 대표 게시물 초안을 돌려준다(저장은 PUT /creators/me/featured-posts). 받지 못한 사진은 failed
    //
    //Future<BlogPhotoImportModel> importBlogPhotos(ImportBlogPhotosDto importBlogPhotosDto) async
    test('test importBlogPhotos', () async {
      // TODO
    });

    // 본인 확인된 블로그의 최근 글(최대 20)과 사진 후보(글마다 최대 10). 저장하지 않는다. 확인 안 됨 403, 너무 자주 부르면 429
    //
    //Future<List<BlogPostCandidateModel>> listBlogPosts() async
    test('test listBlogPosts', () async {
      // TODO
    });

    // 블로그 본인 확인 코드를 받는다(이미 있으면 같은 코드). 프로필에 블로그 아이디가 없으면 409
    //
    //Future<BlogVerificationModel> startBlogVerification() async
    test('test startBlogVerification', () async {
      // TODO
    });
  });
}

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

/// tests for FeedApi
void main() {
  // final instance = FeedApi();

  group('tests for FeedApi', () {
    // 광고주의 릴스 피드(대표 게시물 10개씩). 광고주 계정만(크리에이터 403, 가게 없으면 404). 이 순환에서 본 것은 빼고, 다 봤으면 순환 번호를 올려 처음부터. 끝이면 nextCursor가 null. 틀린 커서는 400.
    //
    //Future<ReelsPageModel> listReels({ String cursor }) async
    test('test listReels', () async {
      // TODO
    });

    // 릴스 한 칸에 1초 이상 머문 것을 본 기록으로 남긴다(지금 순환 번호, 이미 있으면 무시). 지금 보이지 않는 게시물이면 404.
    //
    //Future recordReelView(RecordReelViewDto recordReelViewDto) async
    test('test recordReelView', () async {
      // TODO
    });
  });
}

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

    // 이 판본(v{n})의 게시를 승인한다(브랜드만). 양쪽이 광고 표시를 확인해야 하고(아니면 409), 보내는 version이 판본 번호와 다르면 400, 최신 판본이 아니면 409 STALE_VERSION(details.latestVersion, details.latestDraftId). 승인하면 협업이 APPROVED가 되고 크리에이터에게 알림이 간다.
    //
    //Future<DraftVersionModel> approveDraftVersion(String draftId, ApproveDraftDto approveDraftDto) async
    test('test approveDraftVersion', () async {
      // TODO
    });

    // 초안 제출을 마친다(크리에이터만). 저장소의 실제 파일이 선언과 다르거나 없으면 409. 한 번만 성공하고, 첫 판본이면 GUIDED에서 REVIEWING으로 올라간다. 브랜드에게 알림이 간다.
    //
    //Future<DraftVersionModel> completeDraftVersion(String draftId) async
    test('test completeDraftVersion', () async {
      // TODO
    });

    // 초안에 댓글을 남긴다(당사자만, 최신 판본이 검토 중일 때만). 영상은 초, 카드뉴스는 장 번호, 블로그는 본문 또는 사진 번호에 단다. 한 개에 300자. 이전 판본이거나 게시 승인 뒤면 409. 상대에게 알림이 간다.
    //
    //Future<DraftCommentModel> createDraftComment(String draftId, CreateDraftCommentDto createDraftCommentDto) async
    test('test createDraftComment', () async {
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

    // 내 쪽 \"광고 표시를 확인했어요\"를 켜거나 끈다(당사자만). 상대의 확인은 바뀌지 않는다. 최신 판본이 검토 중이고 게시 승인 전일 때만이고, 아니면 409. 확인은 판본마다 따로다.
    //
    //Future<DraftVersionModel> setDraftAdDisclosure(String draftId, SetAdDisclosureDto setAdDisclosureDto) async
    test('test setDraftAdDisclosure', () async {
      // TODO
    });
  });
}

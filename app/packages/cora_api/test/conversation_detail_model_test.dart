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

// tests for ConversationDetailModel
void main() {
  // final instance = ConversationDetailModel();

  group('test ConversationDetailModel', () {
    // 내가 이 상대를 차단했으면 true.
    // bool blockedByMe
    test('to test the property `blockedByMe`', () async {
      // TODO
    });

    // 서로 관심 전(INQUIRY)의 캠페인 조건. 그 밖은 null.
    // CampaignTermsModel campaignTerms
    test('to test the property `campaignTerms`', () async {
      // TODO
    });

    // 협의를 그만둘 수 있는 단계이면 true.
    // bool canDrop
    test('to test the property `canDrop`', () async {
      // TODO
    });

    // 서로 관심 전, 크리에이터가 캠페인에 관심을 보낼 수 있으면 true.
    // bool canLikeCampaign
    test('to test the property `canLikeCampaign`', () async {
      // TODO
    });

    // 조건 수정 제안을 보낼 수 있는 단계이면 true.
    // bool canProposeTerms
    test('to test the property `canProposeTerms`', () async {
      // TODO
    });

    // 지금 글을 보낼 수 있으면 true(방이 열려 있다).
    // bool canSend
    test('to test the property `canSend`', () async {
      // TODO
    });

    // 크리에이터가 콘텐츠 카드를 보낼 수 있으면 true(카드가 있다).
    // bool canSendContentCard
    test('to test the property `canSendContentCard`', () async {
      // TODO
    });

    // 방의 협업. 협업 없이 오퍼만 가진 방(제안 단계)은 null.
    // String collaborationId
    test('to test the property `collaborationId`', () async {
      // TODO
    });

    // 캠페인 한 줄 또는 가게 이름.
    // String contextLabel
    test('to test the property `contextLabel`', () async {
      // TODO
    });

    // NONE: 계약 동의 전, AWAITING_BRAND: 크리에이터가 동의해 브랜드 결제 대기, CONCLUDED: 체결.
    // ContractProgress contractStatus
    test('to test the property `contractStatus`', () async {
      // TODO
    });

    // ConversationCounterpartModel counterpart
    test('to test the property `counterpart`', () async {
      // TODO
    });

    // String id
    test('to test the property `id`', () async {
      // TODO
    });

    // CollaborationKind kind
    test('to test the property `kind`', () async {
      // TODO
    });

    // ConversationLastMessageModel lastMessage
    test('to test the property `lastMessage`', () async {
      // TODO
    });

    // int lastReadSeq
    test('to test the property `lastReadSeq`', () async {
      // TODO
    });

    // int lastSeq
    test('to test the property `lastSeq`', () async {
      // TODO
    });

    // 이 방의 알림을 꺼 두었으면 true.
    // bool muted
    test('to test the property `muted`', () async {
      // TODO
    });

    // 내 쪽. COMMISSIONER는 맡긴 쪽(사장님·브랜드), CREATOR는 크리에이터.
    // CollaborationRole myRole
    test('to test the property `myRole`', () async {
      // TODO
    });

    // 협업 없이 오퍼만 가진 방(제안 단계)의 머리. 협업이 붙은 방은 null.
    // ConversationOfferHeadModel offerHead
    test('to test the property `offerHead`', () async {
      // TODO
    });

    // 방의 가게 오퍼. 오퍼 없이 생긴 방(브랜드 등)은 null.
    // String offerId
    test('to test the property `offerId`', () async {
      // TODO
    });

    // 내가 먼저 보낸 메시지 요청이면 true.
    // bool requestedByMe
    test('to test the property `requestedByMe`', () async {
      // TODO
    });

    // REQUEST: 내가 답해야 하는 메시지 요청(목록 맨 위에 모인다). 그 밖은 NORMAL.
    // ConversationSection section
    test('to test the property `section`', () async {
      // TODO
    });

    // CollaborationStage stage
    test('to test the property `stage`', () async {
      // TODO
    });

    // 이름 옆 꼬리. 협업 없이 오퍼만 가진 방(제안 단계)은 \"제안 중\", 그 밖은 null.
    // String stageLabel
    test('to test the property `stageLabel`', () async {
      // TODO
    });

    // ConversationStatus status
    test('to test the property `status`', () async {
      // TODO
    });

    // 가게 오퍼의 수락된 판본의 조건(사본). 브랜드 계약은 null.
    // OfferTermsModel storeTerms
    test('to test the property `storeTerms`', () async {
      // TODO
    });

    // 브랜드 계약의 최신 조건 버전. 아직 없으면 null.
    // TermsVersionModel terms
    test('to test the property `terms`', () async {
      // TODO
    });

    // 내 읽은 번호 뒤에 상대나 안내로 온 메시지의 수.
    // int unreadCount
    test('to test the property `unreadCount`', () async {
      // TODO
    });
  });
}

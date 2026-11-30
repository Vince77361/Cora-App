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

/// tests for OffersApi
void main() {
  // final instance = OffersApi();

  group('tests for OffersApi', () {
    //
    //
    //Future<ReceivedOfferModel> acceptOffer(String id, AcceptOfferDto acceptOfferDto) async
    test('test acceptOffer', () async {
      // TODO
    });

    //
    //
    //Future<SentOfferModel> cancelOffer(String id) async
    test('test cancelOffer', () async {
      // TODO
    });

    //
    //
    //Future<ReceivedOfferModel> declineOffer(String id, { DeclineOfferDto declineOfferDto }) async
    test('test declineOffer', () async {
      // TODO
    });

    //
    //
    //Future<EndedOfferModel> endOffer(String id, EndOfferDto endOfferDto) async
    test('test endOffer', () async {
      // TODO
    });

    //
    //
    //Future<StoreHomeSummaryModel> getMyStoreSummary() async
    test('test getMyStoreSummary', () async {
      // TODO
    });

    //
    //
    //Future<List<ReceivedOfferModel>> listReceivedOffers(ReceivedOfferTab tab) async
    test('test listReceivedOffers', () async {
      // TODO
    });

    //
    //
    //Future<List<SentOfferModel>> listSentOffers() async
    test('test listSentOffers', () async {
      // TODO
    });

    //
    //
    // 받는 쪽이 제안 상세에서 최신 판본을 화면에 띄웠을 때 부른다(\"상대가 봤어요\"). 당사자가 아니면 404. 당사자에게는 늘 204이고, 내 차례인 열린 제안의 최신 판본일 때만 기록한다(그 밖에는 조용히 무시).
    //
    //Future markOfferSeen(String id, MarkSeenDto markSeenDto) async
    test('test markOfferSeen', () async {
      // TODO
    });

    //
    //
    // 제안 상세의 \"대화하기\". 이 오퍼의 대화방을 돌려준다(당사자만, 아니면 404). 몇 번 불러도 같은 방이다. 방이 없는 옛 오퍼면 이때 만들고, 이미 끝난 제안이면 읽기만 되는 닫힌 방으로 만든다.
    //
    //Future<OfferConversationModel> openOfferConversation(String id) async
    test('test openOfferConversation', () async {
      // TODO
    });

    //
    //
    //Future<OfferVersionModel> proposeOfferVersion(String id, ProposeVersionDto proposeVersionDto) async
    test('test proposeOfferVersion', () async {
      // TODO
    });

    //
    //
    // 크리에이터가 가게 페이지에서 내 방식으로 제안한다. 열린 오퍼가 없으면 새 오퍼(판본 1은 가게의 모집 조건, 판본 2가 이 제안)를 만들고, 내 차례인 열린 오퍼가 있으면 다음 판본을 낸다.
    //
    //Future<StoreProposalResultModel> proposeToStore(String id, StoreProposalDto storeProposalDto) async
    test('test proposeToStore', () async {
      // TODO
    });

    //
    //
    //Future<SentOfferModel> sendOffer(SendOfferDto sendOfferDto) async
    test('test sendOffer', () async {
      // TODO
    });

    //
    //
    //Future<ReceivedOfferModel> undoDeclineOffer(String id) async
    test('test undoDeclineOffer', () async {
      // TODO
    });
  });
}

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

/// tests for BidsApi
void main() {
  // final instance = BidsApi();

  group('tests for BidsApi', () {
    // 이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.
    //
    //Future<BidBudgetModel> getBidBudget() async
    test('test getBidBudget', () async {
      // TODO
    });

    // 이번 주 입찰 후보(최대 20명). 가까운 지역 → 받고 싶은 분야 일치 → 대표 게시물을 최근에 올린 순.
    //
    //Future<List<BidCandidateModel>> listBidCandidates({ String first }) async
    test('test listBidCandidates', () async {
      // TODO
    });

    // 이번 주에 보낸 입찰과 결과 숫자(수락·대기·거절). 최근에 보낸 순. 거절 이유는 싣지 않는다.
    //
    //Future<BidResultsModel> listBidResults() async
    test('test listBidResults', () async {
      // TODO
    });

    // 이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.
    //
    //Future passBidCandidate(PassBidDto passBidDto) async
    test('test passBidCandidate', () async {
      // TODO
    });

    // 크리에이터에게 입찰을 보낸다(조회수 수당, 상한 = 입찰 금액, 응답 기한 2일). 금액이 30,000·50,000·100,000원이 아니면 400, 이번 주 예산이 없으면 409(details.reason BUDGET_MISSING), 후보가 아니면 404, 남은 예산을 넘으면 409(details.reason BUDGET_EXCEEDED, details.remaining), 열린 오퍼가 있으면 409.
    //
    //Future<SentOfferModel> placeBid(PlaceBidDto placeBidDto) async
    test('test placeBid', () async {
      // TODO
    });

    // 이번 주 입찰 예산을 정하거나 바꾼다. 30,000~10,000,000원, 10,000원 단위(아니면 400). 이미 쓴 금액보다 적으면 409.
    //
    //Future<BidBudgetModel> setBidBudget(SetBidBudgetDto setBidBudgetDto) async
    test('test setBidBudget', () async {
      // TODO
    });
  });
}

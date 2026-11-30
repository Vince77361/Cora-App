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

    // 이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.
    //
    //Future passBidCandidate(PassBidDto passBidDto) async
    test('test passBidCandidate', () async {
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

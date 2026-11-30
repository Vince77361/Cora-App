import 'package:cora/features/bidding/domain/bid_budget.dart';
import 'package:cora/features/bidding/domain/bid_candidate.dart';
import 'package:cora/features/bidding/domain/bid_text.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart'
    show IndustryCategory;
import 'package:flutter_test/flutter_test.dart';

import 'fake_bid_repository.dart';

void main() {
  test('formats money, views, ranges and the per-view hint', () {
    expect(wonComma(320000), '320,000원');
    expect(wonComma(500000), '500,000원');
    expect(bidShort(50000), '5만');
    expect(bidShort(100000), '10만');

    expect(viewsShort(840), '840');
    expect(viewsShort(7200), '7.2천');
    expect(viewsShort(8000), '8천');
    expect(viewsShort(1260), '1.3천');
    expect(viewsShort(12000), '1.2만');
    expect(viewsShort(10000), '1만');
    // 반올림해서 10천이 되면 1만으로 읽는다.
    expect(viewsShort(9960), '1만');

    expect(
      expectedViewsRange(
        const ExpectedViews(min: 7200, max: 12000, estimated: false),
      ),
      '7.2천 – 1.2만 회',
    );
    expect(
      expectedViewsRange(
        const ExpectedViews(min: 840, max: 1260, estimated: true),
      ),
      '840 – 1.3천 회 · 팔로워 기준 추정',
    );
    expect(expectedViewsRange(null), '아직 기록이 없어요');

    const ev = ExpectedViews(min: 7200, max: 12000, estimated: false);
    expect(perViewHint(50000, ev), '약 5원');
    expect(perViewHint(100000, ev), '약 10원');
    // 1원보다 작게 나와도 1원이다.
    expect(
      perViewHint(
        30000,
        const ExpectedViews(min: 80000, max: 120000, estimated: false),
      ),
      '약 1원',
    );
    expect(perViewHint(50000, null), isNull);
  });

  test('describes a card meta line with and without field or followers', () {
    // 분야가 없으면 contentFocus를 쓴다(캔버스 `코디 릴스, 팔로워 2,100명`).
    expect(cardMeta(bidCandidate('c1')), '코디 릴스, 팔로워 2,100명');
    // 분야가 있으면 분야 이름이 먼저다.
    expect(
      cardMeta(
        bidCandidate('c1', field: IndustryCategory.living, followers: 640),
      ),
      '리빙·소품 릴스, 팔로워 640명',
    );
    expect(
      cardMeta(
        bidCandidate(
          'c1',
          contentFocus: null,
          followers: 8200,
          kind: BidCoverKind.photo,
        ),
      ),
      '사진, 팔로워 8,200명',
    );
    expect(cardMeta(bidCandidate('c1', followers: null)), '코디 릴스');
    expect(
      cardMeta(bidCandidate('c1', contentFocus: '  ', followers: null)),
      '릴스',
    );
  });

  test('picks the largest affordable amount as the default chip', () {
    expect(defaultAmount(null), 50000);
    expect(defaultAmount(320000), 50000);
    expect(defaultAmount(50000), 50000);
    expect(defaultAmount(40000), 30000);
    // 하나도 들어가지 않으면 가장 작은 3만 원이다.
    expect(defaultAmount(20000), 30000);
    expect(defaultAmount(0), 30000);
  });

  test('accepts a weekly budget only from 30,000 won in 10,000 won steps', () {
    expect(BidRules.isValidBudget(30000), isTrue);
    expect(BidRules.isValidBudget(500000), isTrue);
    expect(BidRules.isValidBudget(10000000), isTrue);
    expect(BidRules.isValidBudget(20000), isFalse);
    expect(BidRules.isValidBudget(35000), isFalse);
    expect(BidRules.isValidBudget(10010000), isFalse);
  });
}

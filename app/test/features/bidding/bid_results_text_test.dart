import 'package:cora/features/bidding/domain/bid_text.dart';
import 'package:cora/features/offers/domain/offer_view.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_bid_repository.dart';

void main() {
  final now = DateTime.utc(2026, 12, 1, 3);

  test('describes every bid result line and action', () {
    final accepted = bidResult(
      'c1',
      amount: 100000,
      view: OfferView.accepted,
      collaborationId: 'k1',
    );
    expect(bidResultLine(accepted, now), '10만 원 입찰, 수락했어요');
    expect(bidResultAction(accepted), BidResultAction.pay);

    final paid = bidResult(
      'c1',
      amount: 100000,
      view: OfferView.accepted,
      paid: true,
      collaborationId: 'k1',
    );
    expect(bidResultLine(paid, now), '10만 원 입찰, 결제했어요');
    expect(bidResultAction(paid), BidResultAction.viewProgress);

    // 남은 1.2일은 올려서 2일이다.
    final waiting = bidResult(
      'c2',
      respondDueAt: now.add(const Duration(hours: 29)),
    );
    expect(bidResultLine(waiting, now), '5만 원 입찰, 2일 안에 답이 와요');
    expect(bidResultAction(waiting), BidResultAction.waiting);

    final declined = bidResult('c3', amount: 30000, view: OfferView.declined);
    expect(bidResultLine(declined, now), '3만 원 입찰, 거절했어요');
    expect(bidResultAction(declined), BidResultAction.rebid);

    final expired = bidResult('c4', amount: 30000, view: OfferView.expired);
    expect(bidResultLine(expired, now), '3만 원 입찰, 답이 없어 만료됐어요');
    expect(bidResultAction(expired), BidResultAction.rebid);

    final cancelled = bidResult('c5', view: OfferView.cancelled);
    expect(bidResultLine(cancelled, now), '5만 원 입찰, 취소했어요');
    expect(bidResultAction(cancelled), BidResultAction.none);
  });

  test('counts the days left to answer by rounding up', () {
    String line(Duration left) =>
        bidResultLine(bidResult('c2', respondDueAt: now.add(left)), now);

    expect(line(const Duration(hours: 20)), '5만 원 입찰, 오늘 안에 답이 와요');
    expect(
      line(const Duration(hours: 23, minutes: 59)),
      '5만 원 입찰, 오늘 안에 답이 와요',
    );
    expect(line(const Duration(days: 1)), '5만 원 입찰, 1일 안에 답이 와요');
    expect(line(const Duration(days: 1, minutes: 1)), '5만 원 입찰, 2일 안에 답이 와요');
    expect(line(const Duration(days: 2)), '5만 원 입찰, 2일 안에 답이 와요');
    // 기한이 지났는데 아직 만료 작업이 돌지 않았으면 오늘 안에 정리된다.
    expect(line(const Duration(hours: -1)), '5만 원 입찰, 오늘 안에 답이 와요');
  });

  test('has no payment action when an accepted bid has no collaboration', () {
    final r = bidResult('c1', view: OfferView.accepted);
    expect(bidResultAction(r), BidResultAction.none);
  });
}

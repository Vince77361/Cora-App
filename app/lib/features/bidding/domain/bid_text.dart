import 'dart:math' as math;

import '../../../core/text/count_and_date_labels.dart';
import '../../offer_terms/presentation/offer_terms_text.dart' show won;
import '../../offers/domain/offer_view.dart';
import 'bid_budget.dart';
import 'bid_candidate.dart';
import 'bid_result.dart';

// 빠른 입찰(B4·예산·B7)의 숫자를 캔버스 글자로 바꾸는 순수 함수들.

/// 쉼표로 끊은 금액(`320,000원`). B4의 남은 예산과 `총 …`이다.
String wonComma(int amount) => '${withCommas(amount)}원';

/// 입찰가 표지의 짧은 금액(`5만`). 입찰 금액은 늘 만 원 단위다.
String bidShort(int amount) => '${amount ~/ 10000}만';

/// 조회수를 짧게: 1,000 미만은 그대로, 1만 미만은 `천`, 그 위는 `만` 단위로 소수 첫째 자리까지(`.0`은 뺀다).
/// `7200` → `7.2천`, `12000` → `1.2만`. 반올림해 10천이 되면 1만으로 올린다.
String viewsShort(int views) {
  if (views < 1000) return withCommas(views);
  final tenthsOfThousand = (views / 100).round();
  if (tenthsOfThousand < 100) return '${_tenths(tenthsOfThousand)}천';
  return '${_tenths((views / 1000).round())}만';
}

String _tenths(int tenths) {
  final whole = withCommas(tenths ~/ 10);
  final decimal = tenths % 10;
  return decimal == 0 ? whole : '$whole.$decimal';
}

/// 예상 조회수 칸(`8천 – 1.2만 회`). 팔로워로 어림했으면 뒤에 ` · 팔로워 기준 추정`을 붙인다. [ev]가 null이면
/// `아직 기록이 없어요`다. // [제안] 추정 꼬리와 기록 없음 문구(설계 5.3)
String expectedViewsRange(ExpectedViews? ev) {
  if (ev == null) return '아직 기록이 없어요';
  final range = '${viewsShort(ev.min)} – ${viewsShort(ev.max)} 회';
  return ev.estimated ? '$range · 팔로워 기준 추정' : range;
}

/// `조회 1회당` 칸(`약 5원`) = max(1, round(금액 ÷ 예상 조회수 가운데)). 참고 숫자일 뿐 실제 지급은 1,000회당
/// 단가와 상한으로 정산한다. 예상 조회수가 없으면 null이고 화면은 이 칸을 숨긴다.
String? perViewHint(int amount, ExpectedViews? ev) {
  if (ev == null) return null;
  final middle = (ev.min + ev.max) / 2;
  if (middle <= 0) return null;
  final won = math.max(1, (amount / middle).round());
  return '약 ${withCommas(won)}원';
}

/// 카드 이름 아래 한 줄(`코디 릴스, 팔로워 2,100명`). 분야 이름이 먼저이고 없으면 contentFocus, 둘 다 없으면
/// 종류(`릴스`/`사진`)만이다. 팔로워를 모르면 앞부분만 쓴다.
String cardMeta(BidCandidate c) {
  final kind = c.coverKind == BidCoverKind.video ? '릴스' : '사진';
  final focus = c.field?.label ?? c.contentFocus?.trim();
  final head = focus == null || focus.isEmpty ? kind : '$focus $kind';
  final followers = c.followers;
  return followers == null ? head : '$head, 팔로워 ${withCommas(followers)}명';
}

/// 처음 고르는 입찰 금액. `5만 원`이고, 남은 예산이 모자라면 들어가는 가장 큰 금액, 하나도 안 들어가면 `3만 원`이다.
int defaultAmount(int? remaining) {
  if (remaining == null || remaining >= BidRules.preferredAmount) {
    return BidRules.preferredAmount;
  }
  final fits = [
    for (final a in BidRules.amounts)
      if (a <= remaining) a,
  ];
  return fits.isEmpty ? BidRules.amounts.first : fits.last;
}

/// B7 줄 오른쪽의 동작(설계 5.4 표).
enum BidResultAction {
  /// `결제하기` → 결제(A8).
  pay,

  /// `진행 보기` → 협업 진행. // [제안]
  viewProgress,

  /// `대기` 표지. 누를 수 없다.
  waiting,

  /// `다시 입찰` → 그 크리에이터를 맨 앞에 둔 B4.
  rebid,

  /// 동작 없음(취소).
  none,
}

/// B7 줄의 상태 문장(설계 5.4 표). 금액은 `won()`의 짧은 글자(`10만 원`)다. 대기는 응답 기한까지 남은 시간을
/// 올림한 날 수이고, 하루가 안 남았으면(기한이 지났는데 만료 작업이 아직 돌지 않은 때도) `오늘 안에`다.
String bidResultLine(BidResult r, DateTime now) {
  final head = '${won(r.amount)} 입찰';
  return switch (r.view) {
    OfferView.accepted when r.paid => '$head, 결제했어요', // [제안]
    OfferView.accepted => '$head, 수락했어요',
    OfferView.waiting => '$head, ${_answerDue(r.respondDueAt, now)}',
    OfferView.declined => '$head, 거절했어요', // [제안][소유자 답] 이유는 보이지 않는다(B12)
    OfferView.expired => '$head, 답이 없어 만료됐어요', // [제안]
    OfferView.cancelled => '$head, 취소했어요', // [제안]
  };
}

String _answerDue(DateTime due, DateTime now) {
  final left = due.difference(now);
  if (left < const Duration(days: 1)) return '오늘 안에 답이 와요'; // [제안]
  final days = (left.inMicroseconds / Duration.microsecondsPerDay).ceil();
  return '$days일 안에 답이 와요';
}

/// B7 줄의 동작. 수락됐는데 협업이 없으면(서버가 보내지 않는 경우) 갈 곳이 없어 동작을 두지 않는다.
BidResultAction bidResultAction(BidResult r) => switch (r.view) {
  OfferView.accepted when r.collaborationId == null => BidResultAction.none,
  OfferView.accepted =>
    r.paid ? BidResultAction.viewProgress : BidResultAction.pay,
  OfferView.waiting => BidResultAction.waiting,
  OfferView.declined || OfferView.expired => BidResultAction.rebid,
  OfferView.cancelled => BidResultAction.none,
};

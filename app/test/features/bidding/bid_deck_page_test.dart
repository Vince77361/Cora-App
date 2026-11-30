import 'dart:async';
import 'dart:convert';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/bidding/domain/bid_candidate.dart';
import 'package:cora/core/ui/cora_pressable.dart';
import 'package:cora/core/ui/interest_icons.dart';
import 'package:cora/features/bidding/data/api_bid_repository.dart';
import 'package:cora/features/bidding/domain/bid_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:cora/features/bidding/presentation/widgets/bid_card.dart';
import 'package:cora/features/proposals/domain/proposal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart' show routerOf;
import '../proposals/fake_proposal_repository.dart';
import '../store_home/store_home_harness.dart';
import 'bid_harness.dart';
import 'fake_bid_repository.dart';

const _short = '남은 예산이 부족해요.';

FakeBidRepository _three() => FakeBidRepository(
  candidates: [
    bidCandidate('c1'),
    bidCandidate(
      'c2',
      name: '하루 한 컵',
      contentFocus: '리빙',
      followers: 640,
      views: const ExpectedViews(min: 2000, max: 4000, estimated: false),
    ),
    bidCandidate(
      'c3',
      name: '서윤의 작은 취향',
      contentFocus: '소품',
      followers: 8200,
      views: const ExpectedViews(min: 20000, max: 30000, estimated: false),
    ),
  ],
);

Future<void> _swipe(WidgetTester tester, String name, Offset by) async {
  await tester.drag(find.text(name), by);
  await tester.pumpAndSettle();
}

/// `입찰하기` 단추. 도장 글자 `입찰`과 다르다.
Finder get _bidButton => find.text('입찰하기');

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the canvas header, budget and the first card', (
    tester,
  ) async {
    await pumpBids(tester, _three());

    expect(find.text('빠른 입찰'), findsOneWidget);
    expect(find.text('입찰 2건'), findsOneWidget);
    expect(find.text('남은 예산'), findsOneWidget);
    expect(find.text('총 500,000원'), findsOneWidget);
    expect(find.text('320,000원'), findsOneWidget);
    expect(find.text('민의 옷장 기록'), findsOneWidget);
    expect(find.text('코디 릴스, 팔로워 2,100명'), findsOneWidget);
    expect(find.text('입찰가'), findsWidgets);
    expect(find.text('5만'), findsWidgets);
    // 덱이 카드째로 넘기므로 뒤 카드도 숫자 칸을 단다. 값은 맨 위 카드의 것이다.
    expect(find.text('예상 조회수'), findsNWidgets(2));
    expect(find.text('8천 – 1.2만 회'), findsOneWidget);
    expect(find.text('조회 1회당'), findsNWidgets(2));
    expect(find.text('약 5원'), findsOneWidget);
    for (final chip in ['3만 원', '5만 원', '10만 원']) {
      expect(find.text(chip), findsOneWidget);
    }
    expect(find.text('넘기기'), findsOneWidget);
    expect(_bidButton, findsOneWidget);
    expect(find.text(_short), findsNothing);
  });

  testWidgets('lays out the card, chips and buttons at the canvas positions', (
    tester,
  ) async {
    await pumpBids(tester, _three());
    // 캔버스 390 x 844: 머리 64, 상자 안쪽 16, 예산 줄 ~77.5, 사진 330, 칩 위 606.5, 단추 위 754(아래 32).
    final photo = find.descendant(
      of: find.byType(BidCard).last,
      matching: find.byType(ClipRRect),
    );
    expect(tester.getSize(photo.first).height, closeTo(330, 0.5));
    expect(tester.getSize(photo.first).width, 326);
    expect(tester.getTopLeft(photo.first).dy, closeTo(173.5, 1));
    Rect pressable(String text) => tester.getRect(
      find.ancestor(of: find.text(text), matching: find.byType(CoraPressable)),
    );
    expect(pressable('3만 원').top, closeTo(606.5, 1));
    expect(pressable('3만 원').height, 44);
    expect(pressable('입찰하기').top, 754);
    expect(pressable('입찰하기').height, 58);
    expect(pressable('넘기기').left, 16);
    expect(pressable('입찰하기').right, 374);
  });

  testWidgets('swiping right places a bid with the chosen amount', (
    tester,
  ) async {
    final repo = _three();
    await pumpBids(tester, repo);

    await tester.tap(find.text('10만 원'));
    await tester.pumpAndSettle();
    expect(find.text('10만'), findsWidgets);
    expect(find.text('약 10원'), findsOneWidget);

    await _swipe(tester, '민의 옷장 기록', const Offset(300, 0));

    expect(repo.placed, [('c1', 100000)]);
    expect(find.text('민의 옷장 기록님에게 10만 원 입찰했어요.'), findsOneWidget);
    // 다음 카드가 맨 위로 오고 남은 예산과 건수가 줄어든다.
    expect(find.text('리빙 릴스, 팔로워 640명'), findsOneWidget);
    expect(find.text('220,000원'), findsOneWidget);
    expect(find.text('입찰 3건'), findsOneWidget);

    // 단추로도 입찰한다.
    await tester.tap(_bidButton);
    await tester.pumpAndSettle();
    expect(repo.placed, [('c1', 100000), ('c2', 100000)]);
  });

  testWidgets('passes a card right away and saves it in the background', (
    tester,
  ) async {
    final repo = _three();
    final opened = await pumpBids(tester, repo);

    await _swipe(tester, '민의 옷장 기록', const Offset(-300, 0));
    expect(repo.passed, ['c1']);
    expect(repo.placed, isEmpty);
    expect(find.text('리빙 릴스, 팔로워 640명'), findsOneWidget);

    await tester.tap(find.text('넘기기'));
    await tester.pumpAndSettle();
    expect(repo.passed, ['c1', 'c2']);

    // 위로 밀면 받지 않고 카드가 제자리로 돌아온다.
    await _swipe(tester, '서윤의 작은 취향', const Offset(0, -300));
    expect(find.text('소품 릴스, 팔로워 8,200명'), findsOneWidget);
    expect(repo.passed, ['c1', 'c2']);
    expect(repo.placed, isEmpty);

    // 마지막 카드를 넘기면 다 본 상태다.
    await tester.tap(find.text('넘기기'));
    await tester.pumpAndSettle();
    expect(find.text('지금 입찰할 수 있는 크리에이터를 모두 봤어요.'), findsOneWidget);
    expect(find.text('넘긴 크리에이터는 다음 주에 다시 나와요.'), findsOneWidget);
    expect(find.text('입찰 결과 보기'), findsOneWidget);

    await tester.tap(find.text('입찰 결과 보기'));
    await tester.pumpAndSettle();
    expect(opened, [AppRoutes.storeBidResults]);
  });

  testWidgets('disables bidding when the amount exceeds the remaining budget', (
    tester,
  ) async {
    // 남은 예산 40,000원: 처음 금액은 들어가는 가장 큰 3만 원이다.
    final repo = FakeBidRepository(
      budget: bidBudget(used: 460000),
      candidates: [bidCandidate('c1')],
    );
    await pumpBids(tester, repo);
    expect(find.text('40,000원'), findsOneWidget);
    expect(find.text('3만'), findsWidgets);
    expect(find.text(_short), findsNothing);

    await tester.tap(find.text('5만 원'));
    await tester.pumpAndSettle();
    expect(find.text(_short), findsOneWidget);

    await tester.tap(_bidButton);
    await tester.pumpAndSettle();
    expect(repo.placed, isEmpty);

    // 오른쪽으로 밀어도 카드가 돌아온다.
    await _swipe(tester, '민의 옷장 기록', const Offset(300, 0));
    expect(repo.placed, isEmpty);
    expect(find.text('코디 릴스, 팔로워 2,100명'), findsOneWidget);
  });

  testWidgets(
    'returns the card and refreshes the budget on a server budget conflict',
    (tester) async {
      final repo = _three()
        ..exceedWith = 20000
        ..afterConflict = bidBudget(used: 480000, sent: 3);
      await pumpBids(tester, repo);
      expect(repo.fetchBudgetCalls, 1);

      await tester.tap(_bidButton);
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(repo.placed, isEmpty);
      // 카드는 그대로 맨 위이고, 예산을 다시 읽어 남은 금액과 문구가 바뀐다.
      expect(find.text('코디 릴스, 팔로워 2,100명'), findsOneWidget);
      expect(repo.fetchBudgetCalls, 2);
      expect(find.text('20,000원'), findsOneWidget);
      expect(find.text('입찰 3건'), findsOneWidget);
      expect(find.text(_short), findsOneWidget);
    },
  );

  testWidgets('returns the card and asks to retry when the bid fails', (
    tester,
  ) async {
    final repo = _three()..failPlace = true;
    await pumpBids(tester, repo);

    await tester.tap(_bidButton);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    // 예산 밖 이유의 실패(서버 500·연결 실패)는 다시 시도 안내를 보이고 카드를 돌려놓는다.
    expect(tester.takeException(), isNull);
    expect(find.text('잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    await tester.pumpAndSettle();
    expect(repo.placed, isEmpty);
    expect(find.text('코디 릴스, 팔로워 2,100명'), findsOneWidget);
    expect(find.text('320,000원'), findsOneWidget);
    expect(find.text('입찰 2건'), findsOneWidget);

    // 돌아온 카드로 다시 입찰할 수 있다.
    repo.failPlace = false;
    await tester.tap(_bidButton);
    await tester.pumpAndSettle();
    expect(repo.placed, [('c1', 50000)]);
  });

  testWidgets('asks to retry when the real repository gets a server 500', (
    tester,
  ) async {
    // 시뮬레이터에서 본 길 그대로: 생성 클라이언트 + 실제 저장소, POST /bids만 500.
    final http = FakeHttpClient()
      ..respond = ((r) =>
          r.method == 'POST' && r.url.path == '/bids' ? 500 : 200);
    final bodies = <String, String>{
      '/bids/budget': jsonEncode({
        'weekStart': '2026-11-30',
        'amount': 500000,
        'used': 0,
        'remaining': 500000,
        'sentCount': 0,
      }),
      '/bids/candidates': jsonEncode([
        {
          'creatorId': 'c1',
          'displayName': '민의 옷장 기록',
          'coverUrl': 'https://x/c1.jpg',
          'coverKind': 'PHOTO',
          'field': null,
          'contentFocus': '코디',
          'followers': 2100,
          'expectedViews': {'min': 3200, 'max': 5400, 'estimated': false},
          'otherSido': null,
        },
      ]),
    };
    http.beforeRespond = () {
      final path = http.requests.last.url.path;
      http.body =
          bodies[path] ??
          jsonEncode({
            'error': {'code': 'INTERNAL', 'message': '서버 오류', 'details': null},
          });
    };
    final repo = ApiBidRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = http,
    );
    await pumpBids(tester, repo);
    expect(find.text('입찰 0건'), findsOneWidget);

    await tester.tap(_bidButton);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('500,000원'), findsOneWidget);
    expect(find.text('입찰 0건'), findsOneWidget);
    expect(find.text('코디 릴스, 팔로워 2,100명'), findsNothing);
    expect(find.text('코디 사진, 팔로워 2,100명'), findsOneWidget);
  });

  testWidgets('opens the budget page when the budget is gone at bid time', (
    tester,
  ) async {
    final repo = _three()..missingOnPlace = true;
    await pumpBids(tester, repo);

    await tester.tap(_bidButton);
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.text('이번 주에 얼마까지 쓸까요?'), findsOneWidget);
    expect(find.text('잠시 뒤 다시 시도해 주세요.'), findsNothing);
    expect(repo.placed, isEmpty);
  });

  testWidgets('blocks other swipes while the bid is being sent', (
    tester,
  ) async {
    final gate = Completer<void>();
    final repo = _three()..placeGate = gate;
    await pumpBids(tester, repo);

    await tester.tap(_bidButton);
    await tester.pumpAndSettle();
    // 서버 응답을 기다리는 동안 다른 카드를 넘기지 못한다.
    await tester.tap(find.text('넘기기'));
    await tester.pumpAndSettle();
    expect(repo.passed, isEmpty);

    gate.complete();
    await tester.pumpAndSettle();
    expect(repo.placed, [('c1', 50000)]);
    expect(find.text('리빙 릴스, 팔로워 640명'), findsOneWidget);
  });

  testWidgets('does not touch the closed page when a pending bid finishes', (
    tester,
  ) async {
    final gate = Completer<void>();
    final repo = _three()..placeGate = gate;
    await pumpBids(tester, repo);

    await tester.tap(_bidButton);
    await tester.pumpAndSettle();
    // 서버 답을 기다리는 동안 닫는다(닫기 X는 그동안에도 눌린다).
    await tester.tap(find.byType(InterestIcon));
    await tester.pumpAndSettle();
    expect(find.text('opened /store/proposals'), findsOneWidget);

    gate.complete();
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(repo.placed, [('c1', 50000)]);
  });

  testWidgets('does not touch the closed page when a pending refill finishes', (
    tester,
  ) async {
    final gate = Completer<void>();
    final repo = FakeBidRepository(
      candidates: [
        bidCandidate('c1', name: '하나'),
        bidCandidate('c2', name: '둘'),
        bidCandidate('c3', name: '셋'),
        bidCandidate('c4', name: '넷'),
      ],
      morePages: [
        [bidCandidate('c5', name: '다섯')],
      ],
    )..refillGate = gate;
    await pumpBids(tester, repo);

    await tester.tap(find.text('넘기기'));
    await tester.pumpAndSettle();
    expect(repo.fetchCandidatesCalls, 2);
    await tester.tap(find.byType(InterestIcon));
    await tester.pumpAndSettle();

    gate.complete();
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('bids the amount shown when the swipe started', (tester) async {
    final repo = _three();
    await pumpBids(tester, repo);

    await tester.tap(_bidButton);
    // 카드가 날아가는 도중(280ms 안)에 다른 칩을 누른다.
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.text('10만 원'));
    await tester.pumpAndSettle();

    expect(repo.placed, [('c1', 50000)]);
    expect(find.text('민의 옷장 기록님에게 5만 원 입찰했어요.'), findsOneWidget);
  });

  testWidgets('fetches more candidates at three cards and skips known ones', (
    tester,
  ) async {
    final repo = FakeBidRepository(
      candidates: [
        bidCandidate('c1', name: '하나'),
        bidCandidate('c2', name: '둘'),
        bidCandidate('c3', name: '셋'),
        bidCandidate('c4', name: '넷'),
      ],
      morePages: [
        [
          bidCandidate('c3', name: '셋'),
          bidCandidate('c4', name: '넷'),
          bidCandidate('c5', name: '다섯'),
        ],
      ],
    );
    await pumpBids(tester, repo);
    expect(repo.fetchCandidatesCalls, 1);

    // 하나를 넘기면 셋이 남아 더 받는다. 이미 있는 셋·넷은 빼고 다섯만 붙는다.
    await tester.tap(find.text('넘기기'));
    await tester.pumpAndSettle();
    expect(repo.fetchCandidatesCalls, 2);

    // 다시 셋이 남으면 한 번 더 묻고, 새로 온 사람이 없으면 더 묻지 않는다.
    for (var i = 0; i < 4; i++) {
      await tester.tap(find.text('넘기기'));
      await tester.pumpAndSettle();
    }
    expect(repo.passed, ['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(repo.fetchCandidatesCalls, 3);
    expect(find.text('지금 입찰할 수 있는 크리에이터를 모두 봤어요.'), findsOneWidget);
  });

  testWidgets('passes the first creator through to the candidates', (
    tester,
  ) async {
    final repo = _three();
    await pumpBids(tester, repo, initial: AppRoutes.storeBidsFirst('c9'));
    expect(repo.firsts, ['c9']);
  });

  testWidgets('shows the empty state when there is nobody to bid on', (
    tester,
  ) async {
    await pumpBids(tester, FakeBidRepository(candidates: []));
    expect(find.text('아직 입찰할 수 있는 크리에이터가 없어요.'), findsOneWidget);
    expect(find.text('인스타그램을 연동하고 대표 게시물을 올린 크리에이터가 여기에 나와요.'), findsOneWidget);
  });

  testWidgets('opens the budget page from the budget bar', (tester) async {
    final repo = _three();
    await pumpBids(tester, repo);
    await tester.tap(find.text('남은 예산'));
    await tester.pumpAndSettle();
    expect(find.text('이번 주에 얼마까지 쓸까요?'), findsOneWidget);
    // 지금 예산(50만 원)이 골라져 있다.
    await tester.tap(find.text('이 예산으로 입찰하기'));
    await tester.pumpAndSettle();
    expect(repo.budgetSets, [500000]);
    expect(find.text('빠른 입찰'), findsOneWidget);
  });

  testWidgets('opens the results from the header', (tester) async {
    final opened = await pumpBids(tester, _three());
    await tester.tap(find.text('입찰 2건'));
    await tester.pumpAndSettle();
    expect(opened, [AppRoutes.storeBidResults]);
  });

  testWidgets('opens the quick bid from the proposals header', (tester) async {
    final repo = _three();
    await pumpStoreHome(
      tester,
      overrides: [
        proposalRepositoryProvider.overrideWithValue(FakeProposalRepository()),
        bidRepositoryProvider.overrideWithValue(repo),
      ],
    );
    routerOf(tester).push(AppRoutes.storeProposals);
    await tester.pumpAndSettle();

    await tester.tap(find.text('빠른 입찰'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.storeBids);
    expect(find.text('민의 옷장 기록'), findsOneWidget);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await pumpBids(tester, _three(), smallPhoneLargeText: true);
    expect(tester.takeException(), isNull);
    expect(_bidButton, findsOneWidget);
    expect(find.text('민의 옷장 기록'), findsOneWidget);

    await tester.tap(find.text('5만 원'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  Finder box(Color color) => find.byWidgetPredicate(
    (w) =>
        w is DecoratedBox &&
        w.decoration is BoxDecoration &&
        (w.decoration as BoxDecoration).color == color,
  );

  testWidgets('uses the canvas colors in dark mode', (tester) async {
    await pumpBids(tester, _three(), theme: coraDarkTheme);
    final c = CoraColors.dark;
    // 고른 금액 칩 #F2F3F5, 나머지 칩과 숫자 칸 #1C1E22, 넘기기 #F2F3F5, 입찰하기 라임.
    expect(box(c.surfaceSelected), findsWidgets);
    // 고르지 않은 칩 둘과 숫자 칸 둘(맨 위·뒤 카드에 하나씩).
    expect(box(c.surface), findsNWidgets(6));
    expect(box(c.accent), findsOneWidget);
    expect(box(c.progressTrack), findsOneWidget);
  });
}

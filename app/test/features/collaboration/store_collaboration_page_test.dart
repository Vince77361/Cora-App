import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/collaboration/presentation/pages/store_collaboration_page.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/view_report/domain/view_report.dart';
import 'package:cora/features/server_config/domain/server_config.dart';
import 'package:cora/features/server_config/domain/server_config_repository.dart';
import 'package:cora/features/store_result/domain/store_result_repository.dart';
import 'package:flutter/material.dart' hide StepState;
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../store_home/store_home_harness.dart';
import 'collaboration_harness.dart' show FakeMailLauncher;
import 'fake_collaboration_repository.dart';
import '../server_config/fake_server_config_repository.dart';
import '../store_result/fake_store_result_repository.dart';
import 'store_collaboration_harness.dart';

const _id = storeCollaborationId;
const _url = 'https://www.instagram.com/reel/abc';

/// 사장님 쪽 협업. 상대는 크리에이터의 활동 이름이다.
Collaboration _owned({
  CollaborationStage stage = CollaborationStage.funded,
  StepKey now = StepKey.visit,
  String? submittedUrl,
  int? currentViews,
  int? expectedRefund,
  DateTime? countingEndsAt,
  bool canRequestCancel = false,
  CancelRequest? cancelRequest,
  CollaborationSettlement? settlement,
  List<CollaborationStep>? steps,
}) => collaboration(
  id: _id,
  storeName: '하루 한 컵',
  role: CollaborationRole.commissioner,
  stage: stage,
  now: now,
  steps: steps,
  submittedUrl: submittedUrl,
  currentViews: currentViews,
  expectedRefund: expectedRefund,
  countingEndsAt: countingEndsAt,
  canRequestCancel: canRequestCancel,
  cancelRequest: cancelRequest,
  settlement: settlement,
);

Collaboration _counting() => _owned(
  stage: CollaborationStage.counting,
  now: StepKey.settle,
  submittedUrl: _url,
  currentViews: 4320,
  expectedRefund: 56800,
  countingEndsAt: DateTime.utc(2026, 11, 18, 12),
);

FakeCollaborationRepository _repo(Collaboration c) =>
    FakeCollaborationRepository(active: [c]);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows held amount, views and expected refund', (tester) async {
    await pumpStoreCollaboration(tester, repo: _repo(_counting()));

    expect(topPath(tester), AppRoutes.storeCollaboration(_id));
    expect(find.text('하루 한 컵과의 협업'), findsOneWidget);
    expect(find.text('보관 중인 금액'), findsOneWidget);
    expect(find.text('100,000원'), findsOneWidget);
    expect(find.text('현재 조회수'), findsOneWidget);
    expect(find.text('4,320회'), findsOneWidget);
    expect(find.text('예상 환급액'), findsOneWidget);
    expect(find.text('56,800원'), findsOneWidget);
    expect(find.text('크리에이터가 링크를 제출하면 집계가 시작돼요.'), findsNothing);
    expect(find.text('문의하기'), findsOneWidget);
  });

  testWidgets('shows the escrow as it is with the benefit line below', (
    tester,
  ) async {
    final c = collaboration(
      id: _id,
      storeName: '하루 한 컵',
      role: CollaborationRole.commissioner,
      terms: const OfferTerms(
        format: ContentFormat.reels,
        reward: Reward(
          voucher: Voucher(name: '식사권', value: 40000, people: 2),
          fixedCash: 30000,
          viewPay: ViewPay(ratePerThousand: 2000, cap: 60000),
        ),
      ),
      escrowAmount: 90000,
    );
    await pumpStoreCollaboration(tester, repo: _repo(c));

    expect(find.text('90,000원'), findsOneWidget);
    expect(find.text('+ 식사권 40,000원 · 2인 (방문 때 사용)'), findsOneWidget);
    // 마지막 단계의 부제는 보관액이 아니라 조회수 수당 상한이다.
    expect(find.text('최대 6만 원'), findsOneWidget);
  });

  testWidgets('uses the right particle for the activity name', (tester) async {
    final c = collaboration(
      id: _id,
      storeName: '서아',
      role: CollaborationRole.commissioner,
    );
    await pumpStoreCollaboration(tester, repo: _repo(c));

    expect(find.text('서아와의 협업'), findsOneWidget);
  });

  testWidgets('explains that counting starts after the link is submitted', (
    tester,
  ) async {
    await pumpStoreCollaboration(tester, repo: _repo(_owned()));

    expect(find.text('보관 중인 금액'), findsOneWidget);
    expect(find.text('100,000원'), findsOneWidget);
    expect(find.text('크리에이터가 링크를 제출하면 집계가 시작돼요.'), findsOneWidget);
    expect(find.text('현재 조회수'), findsNothing);
    expect(find.text('올라온 콘텐츠 보기'), findsNothing);
  });

  testWidgets('does not say money is held before the store has paid', (
    tester,
  ) async {
    // 서버의 보관액은 결제 전에 0이고, 조회수당 조건은 그대로 있다.
    final c = collaboration(
      id: _id,
      storeName: '하루 한 컵',
      role: CollaborationRole.commissioner,
      stage: CollaborationStage.awaitingPayment,
      now: StepKey.paid,
      escrowAmount: 0,
    );
    await pumpStoreCollaboration(tester, repo: _repo(c));

    expect(find.text('보관 중인 금액'), findsNothing);
    expect(find.text('0원'), findsNothing);
    expect(find.text('결제를 기다리고 있어요'), findsOneWidget);
    // 상한은 조건에서 읽는다.
    expect(find.text('최대 10만 원'), findsOneWidget);
  });

  testWidgets(
    'shows the voucher instead of a held amount without a reward per view',
    (tester) async {
      final c = collaboration(
        id: _id,
        storeName: '하루 한 컵',
        role: CollaborationRole.commissioner,
        escrowAmount: 0,
        terms: const OfferTerms(
          format: ContentFormat.shorts,
          reward: Reward(voucher: Voucher(name: '빵 세트', value: 30000)),
        ),
      );
      await pumpStoreCollaboration(tester, repo: _repo(c));

      expect(find.text('보관 중인 금액'), findsNothing);
      expect(find.text('빵 세트'), findsOneWidget);
      expect(find.text('0원'), findsNothing);
      expect(find.text('크리에이터가 링크를 제출하면 집계가 시작돼요.'), findsNothing);
      expect(find.textContaining('최대'), findsNothing);
    },
  );

  testWidgets('names the steps in the owner words', (tester) async {
    await pumpStoreCollaboration(tester, repo: _repo(_owned()));

    for (final text in [
      '오퍼 수락됨',
      '결제 완료',
      '크리에이터 방문·촬영',
      '콘텐츠 게시',
      '11월 23일까지',
      '7일 집계 후 정산',
    ]) {
      expect(find.text(text), findsOneWidget, reason: text);
    }
    expect(find.text('오퍼 수락'), findsNothing);
    expect(find.text('가게 결제 완료'), findsNothing);
  });

  testWidgets('opens the submitted content link', (tester) async {
    final links = FakeLinkLauncher();
    await pumpStoreCollaboration(
      tester,
      repo: _repo(_counting()),
      links: links,
    );

    await tester.tap(find.text('올라온 콘텐츠 보기'));
    await tester.pumpAndSettle();

    expect(links.opened, [Uri.parse(_url)]);
  });

  testWidgets('toasts when the content link cannot be opened', (tester) async {
    final links = FakeLinkLauncher()..opens = false;
    await pumpStoreCollaboration(
      tester,
      repo: _repo(_counting()),
      links: links,
    );

    await tester.tap(find.text('올라온 콘텐츠 보기'));
    await tester.pumpAndSettle();

    expect(find.text('링크를 열지 못했어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(StoreCollaborationPage),
        matching: find.text('링크를 열지 못했어요.'),
      ),
      findsNothing,
    );

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('링크를 열지 못했어요.'), findsNothing);
    await tester.tap(find.text('올라온 콘텐츠 보기'));
    await tester.pumpAndSettle();
    expect(find.text('링크를 열지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('does not open a link that is not http', (tester) async {
    final links = FakeLinkLauncher();
    final c = _owned(
      stage: CollaborationStage.counting,
      now: StepKey.settle,
      submittedUrl: 'javascript:alert(1)',
      currentViews: 1,
      expectedRefund: 1,
    );
    await pumpStoreCollaboration(tester, repo: _repo(c), links: links);

    await tester.tap(find.text('올라온 콘텐츠 보기'));
    await tester.pumpAndSettle();

    expect(links.opened, isEmpty);
    expect(find.text('링크를 열지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets(
    'sends a cancel request after confirmation and shows the banner',
    (tester) async {
      final repo = _repo(_owned(canRequestCancel: true));
      await pumpStoreCollaboration(tester, repo: repo);

      expect(find.text('취소 요청을 보냈어요. 3일 안에 답이 없으면 요청이 사라져요.'), findsNothing);
      await tester.tap(find.bySemanticsLabel('더보기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('협업 취소 요청'));
      await tester.pumpAndSettle();

      expect(find.text('크리에이터가 동의하면 취소되고 결제 금액을 모두 돌려받아요.'), findsOneWidget);
      expect(repo.cancelRequested, isEmpty);

      // 닫으면 아무것도 보내지 않는다.
      await tester.tap(find.text('그대로 두기'));
      await tester.pumpAndSettle();
      expect(repo.cancelRequested, isEmpty);

      await tester.tap(find.bySemanticsLabel('더보기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('협업 취소 요청'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('요청하기'));
      await tester.pumpAndSettle();

      expect(repo.cancelRequested, [_id]);
      expect(topPath(tester), AppRoutes.storeCollaboration(_id));
      expect(find.text('취소 요청을 보냈어요. 3일 안에 답이 없으면 요청이 사라져요.'), findsOneWidget);
      // 요청이 걸려 있는 동안에는 다시 요청할 수 없다.
      expect(find.bySemanticsLabel('더보기'), findsNothing);
    },
  );

  testWidgets('shows the banner while a request of mine is pending', (
    tester,
  ) async {
    final c = _owned(
      cancelRequest: CancelRequest(
        id: 'req-1',
        expiresAt: DateTime.utc(2026, 11, 14, 12),
        requestedByMe: true,
      ),
    );
    await pumpStoreCollaboration(tester, repo: _repo(c));

    expect(find.text('취소 요청을 보냈어요. 3일 안에 답이 없으면 요청이 사라져요.'), findsOneWidget);
    expect(find.bySemanticsLabel('더보기'), findsNothing);
  });

  testWidgets('hides the cancel request menu once counting has started', (
    tester,
  ) async {
    await pumpStoreCollaboration(tester, repo: _repo(_counting()));

    expect(find.bySemanticsLabel('더보기'), findsNothing);
  });

  testWidgets('toasts the server message when the request is refused', (
    tester,
  ) async {
    final repo = _repo(_owned(canRequestCancel: true))
      ..failAction = const CollaborationFailure(
        conflict: true,
        message: '지금은 취소를 요청할 수 없는 협업이에요.',
      );
    await pumpStoreCollaboration(tester, repo: repo);

    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('협업 취소 요청'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('요청하기'));
    await tester.pumpAndSettle();

    // 토스트로만 뜨고 아래 단추 위 본문에는 남지 않는다.
    expect(find.text('지금은 취소를 요청할 수 없는 협업이에요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(StoreCollaborationPage),
        matching: find.text('지금은 취소를 요청할 수 없는 협업이에요.'),
      ),
      findsNothing,
    );
    expect(find.text('취소 요청을 보냈어요. 3일 안에 답이 없으면 요청이 사라져요.'), findsNothing);
    expect(topPath(tester), AppRoutes.storeCollaboration(_id));

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('지금은 취소를 요청할 수 없는 협업이에요.'), findsNothing);
    await tester.tap(find.bySemanticsLabel('더보기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('협업 취소 요청'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('요청하기'));
    await tester.pumpAndSettle();
    expect(find.text('지금은 취소를 요청할 수 없는 협업이에요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('shows the final payout and refund when settled', (tester) async {
    final c = _owned(
      stage: CollaborationStage.settled,
      steps: [
        for (final key in StepKey.values)
          CollaborationStep(key: key, state: StepState.done),
      ],
      submittedUrl: _url,
      settlement: const CollaborationSettlement(
        finalViews: 4320,
        payoutAmount: 43200,
        refundAmount: 56800,
      ),
    );
    await pumpStoreCollaboration(tester, repo: _repo(c));

    expect(find.text('정산이 끝났어요.'), findsOneWidget);
    expect(find.text('지급 43,200원 · 환급 56,800원'), findsOneWidget);
    expect(find.text('보관 중인 금액'), findsNothing);
    expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
    expect(find.bySemanticsLabel('더보기'), findsNothing);
    // 끝난 협업에는 7일 결과(G1) 입구가 있다.
    expect(find.text('7일 결과 보기'), findsOneWidget);
  });

  testWidgets('opens the seven day result from a settled collaboration', (
    tester,
  ) async {
    final c = _owned(
      stage: CollaborationStage.settled,
      steps: [
        for (final key in StepKey.values)
          CollaborationStep(key: key, state: StepState.done),
      ],
      submittedUrl: _url,
      settlement: const CollaborationSettlement(
        finalViews: 12500,
        payoutAmount: 25000,
        refundAmount: 35000,
      ),
    );
    await pumpStoreCollaboration(
      tester,
      repo: _repo(c),
      overrides: [
        storeResultRepositoryProvider.overrideWithValue(
          FakeStoreResultRepository(),
        ),
      ],
    );

    await tester.tap(find.text('7일 결과 보기'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.storeResult(_id));
    expect(find.text('12,500회'), findsOneWidget);
  });

  testWidgets('has no seven day result before settling', (tester) async {
    await pumpStoreCollaboration(
      tester,
      repo: _repo(
        _owned(
          stage: CollaborationStage.counting,
          now: StepKey.settle,
          submittedUrl: _url,
          currentViews: 4320,
          expectedRefund: 56800,
          countingEndsAt: DateTime.utc(2026, 11, 18, 12),
        ),
      ),
    );
    expect(find.text('7일 결과 보기'), findsNothing);
  });

  testWidgets('has no seven day result for a voucher only collaboration', (
    tester,
  ) async {
    final c = collaboration(
      id: _id,
      storeName: '하루 한 컵',
      role: CollaborationRole.commissioner,
      stage: CollaborationStage.settled,
      terms: const OfferTerms(
        format: ContentFormat.reels,
        reward: Reward(voucher: Voucher(name: '식사권', value: 40000)),
      ),
      submittedUrl: _url,
    );
    await pumpStoreCollaboration(tester, repo: _repo(c));

    expect(find.text('7일 결과 보기'), findsNothing);
  });

  testWidgets('opens the mail composer with the operator address', (
    tester,
  ) async {
    final mail = FakeMailLauncher();
    await pumpStoreCollaboration(tester, repo: _repo(_owned()), mail: mail);

    await tester.tap(find.text('문의하기'));
    await tester.pumpAndSettle();

    expect(mail.composed.single.subject, '[Cora] 협업 c0ffee11 문의');
    expect(mail.composed.single.to, isNull);
  });

  testWidgets('shows an error with retry when loading fails', (tester) async {
    final repo = _repo(_owned())..failFetch = true;
    await pumpStoreCollaboration(tester, repo: repo);

    expect(find.text('협업을 불러오지 못했어요.'), findsOneWidget);
    repo.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('하루 한 컵과의 협업'), findsOneWidget);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    final c = _owned(
      stage: CollaborationStage.counting,
      now: StepKey.settle,
      submittedUrl: _url,
      currentViews: 4320,
      expectedRefund: 56800,
      countingEndsAt: DateTime.utc(2026, 11, 18, 12),
      cancelRequest: CancelRequest(
        id: 'req-1',
        expiresAt: DateTime.utc(2026, 11, 14, 12),
        requestedByMe: true,
      ),
    );
    await pumpStoreCollaboration(
      tester,
      repo: _repo(c),
      smallPhoneLargeText: true,
    );

    expect(tester.takeException(), isNull);
    expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
  });

  group('delivery confirmation', () {
    const pendingGuide = '12월 3일 09시까지 확인하지 않으면 자동으로 확인돼요. 확인해야 크리에이터에게 지급돼요.';

    /// 링크를 낸 뒤 사장님 확인을 기다리는 협업.
    Collaboration pending() => withDelivery(
      _owned(
        stage: CollaborationStage.counting,
        now: StepKey.settle,
        submittedUrl: _url,
        currentViews: 0,
        countingEndsAt: DateTime.utc(2026, 12, 8, 3),
        steps: stepsAt(StepKey.settle, acceptedAt: DateTime.utc(2026, 11, 10)),
      ),
      delivery(),
    );

    testWidgets(
      'shows the owner the delivery box with the link and two buttons while pending',
      (tester) async {
        final links = FakeLinkLauncher();
        await pumpStoreCollaboration(
          tester,
          repo: _repo(pending()),
          links: links,
        );

        expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsOneWidget);
        expect(find.text(_url), findsOneWidget);
        expect(find.text(pendingGuide), findsOneWidget);
        expect(find.text('문제가 있어요'), findsOneWidget);
        expect(find.text('납품 확인'), findsOneWidget);
        // 상자가 링크 줄을 가져가서 같은 링크로 가는 단추가 하나 더 있지 않다.
        expect(find.text('올라온 콘텐츠 보기'), findsNothing);

        await tester.tap(find.text(_url));
        await tester.pumpAndSettle();
        expect(links.opened, [Uri.parse(_url)]);
      },
    );

    testWidgets('confirms the delivery and hides the box', (tester) async {
      final repo = _repo(pending());
      await pumpStoreCollaboration(tester, repo: repo);

      await tester.tap(find.text('납품 확인'));
      await tester.pumpAndSettle();

      expect(repo.confirmedDeliveries, [_id]);
      expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsNothing);
      expect(find.text('납품 확인'), findsNothing);
      expect(find.text('납품을 확인했어요'), findsOneWidget);
      // 확인 뒤에는 링크를 다시 볼 수 있다.
      expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
    });

    testWidgets(
      'sends a dispute with a reason and an optional note of at most 200 characters',
      (tester) async {
        final repo = _repo(pending());
        await pumpStoreCollaboration(tester, repo: repo);

        await tester.tap(find.text('문제가 있어요'));
        await tester.pumpAndSettle();

        for (final reason in [
          '링크가 열리지 않아요',
          '약속한 콘텐츠가 아니에요',
          '게시물이 내려갔어요',
          '기타',
        ]) {
          expect(find.text(reason), findsOneWidget, reason: reason);
        }
        expect(find.text('협업이 잠시 멈추고 운영팀이 양쪽에 연락드려요.'), findsOneWidget);
        // 사유를 고르기 전에는 보낼 수 없다.
        await tester.tap(find.text('운영팀에 알리기'));
        await tester.pumpAndSettle();
        expect(repo.disputedDeliveries, isEmpty);

        await tester.tap(find.text('게시물이 내려갔어요'));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), '가' * 250);
        await tester.pumpAndSettle();
        expect(
          tester.widget<TextField>(find.byType(TextField)).controller!.text,
          hasLength(200),
        );

        await tester.tap(find.text('운영팀에 알리기'));
        await tester.pumpAndSettle();

        expect(repo.disputedDeliveries, hasLength(1));
        expect(repo.disputedDeliveries.single.id, _id);
        expect(
          repo.disputedDeliveries.single.reason,
          DeliveryDisputeReason.postRemoved,
        );
        expect(repo.disputedDeliveries.single.note, '가' * 200);
        // 시트가 닫히고 협업이 멈춘 모양으로 바뀐다.
        expect(find.text('운영팀에 알리기'), findsNothing);
        expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsNothing);
        expect(find.text('운영팀이 확인하고 있어요'), findsOneWidget);
      },
    );

    testWidgets(
      'sends a dispute without a note when the description is empty',
      (tester) async {
        final repo = _repo(pending());
        await pumpStoreCollaboration(tester, repo: repo);

        await tester.tap(find.text('문제가 있어요'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('링크가 열리지 않아요'));
        await tester.enterText(find.byType(TextField), '   ');
        await tester.pumpAndSettle();
        await tester.tap(find.text('운영팀에 알리기'));
        await tester.pumpAndSettle();

        expect(
          repo.disputedDeliveries.single.reason,
          DeliveryDisputeReason.linkBroken,
        );
        expect(repo.disputedDeliveries.single.note, isNull);
      },
    );

    testWidgets(
      'hides the delivery box when the server turned confirmation off',
      (tester) async {
        final off = ServerConfig(
          reward: sampleServerConfig.reward,
          feeRates: sampleServerConfig.feeRates,
          deliveryConfirmationEnabled: false,
        );
        await pumpStoreCollaboration(
          tester,
          repo: _repo(pending()),
          overrides: [
            serverConfigRepositoryProvider.overrideWithValue(
              FakeServerConfigRepository(config: off),
            ),
          ],
        );

        expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsNothing);
        expect(find.text('납품 확인'), findsNothing);
        expect(find.text('문제가 있어요'), findsNothing);
        // 링크는 늘 있던 단추로 본다.
        expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
      },
    );

    testWidgets(
      'hides the delivery box while the collaboration is halted for another reason',
      (tester) async {
        // 신고·운영 멈춤: 확인 행은 아직 PENDING인데 서버는 집계 중(COUNTING)에서만 확인·이의를 받는다(409).
        final halted = withDelivery(
          pending(),
          delivery(),
          stage: CollaborationStage.halted,
        );
        await pumpStoreCollaboration(tester, repo: _repo(halted));

        expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsNothing);
        expect(find.text('납품 확인'), findsNothing);
        expect(find.text('문제가 있어요'), findsNothing);
        // 링크는 늘 있던 단추로 본다.
        expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
      },
    );

    testWidgets('shows no box for a collaboration without a delivery row', (
      tester,
    ) async {
      await pumpStoreCollaboration(tester, repo: _repo(_counting()));

      expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsNothing);
      expect(find.text('올라온 콘텐츠 보기'), findsOneWidget);
    });

    testWidgets(
      'refreshes to the current state when the delivery was already decided',
      (tester) async {
        final repo = _repo(pending())
          ..failAction = const CollaborationFailure(
            conflict: true,
            message: '이미 처리된 납품이에요.',
          );
        await pumpStoreCollaboration(tester, repo: repo);
        // 눌리기 전에 자동 확인이 먼저 끝났다.
        repo.active = [
          withDelivery(
            pending(),
            delivery(
              status: DeliveryStatus.confirmed,
              confirmedAt: DateTime.utc(2026, 12, 3),
              confirmedBy: DeliveryConfirmedBy.auto,
            ),
          ),
        ];

        await tester.tap(find.text('납품 확인'));
        await tester.pumpAndSettle();

        expect(find.text('이미 처리된 납품이에요.'), findsOneWidget);
        expect(
          find.descendant(
            of: find.byType(StoreCollaborationPage),
            matching: find.text('이미 처리된 납품이에요.'),
          ),
          findsNothing,
        );
        expect(find.text('올라온 콘텐츠를 확인해 주세요'), findsNothing);
        expect(find.text('납품을 확인했어요'), findsOneWidget);
        await tester.pump(const Duration(seconds: 4));
      },
    );

    testWidgets('keeps the sheet open and toasts when a dispute fails', (
      tester,
    ) async {
      final repo = _repo(pending())
        ..failAction = const CollaborationFailure(message: '잠시 뒤에 다시 해 주세요.');
      await pumpStoreCollaboration(tester, repo: repo);

      await tester.tap(find.text('문제가 있어요'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('기타'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('운영팀에 알리기'));
      await tester.pumpAndSettle();

      // 쓴 글을 잃지 않게 시트는 열려 있고, 문구는 시트 위 토스트로 하나만 보인다.
      expect(find.text('운영팀에 알리기'), findsOneWidget);
      expect(find.text('잠시 뒤에 다시 해 주세요.'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.text('잠시 뒤에 다시 해 주세요.'),
        ),
        findsNothing,
      );

      // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
      await tester.pump(const Duration(seconds: 4));
      expect(find.text('잠시 뒤에 다시 해 주세요.'), findsNothing);
      await tester.tap(find.text('운영팀에 알리기'));
      await tester.pumpAndSettle();
      expect(find.text('잠시 뒤에 다시 해 주세요.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
    });

    testWidgets('keeps five steps in the progress bar', (tester) async {
      await pumpStoreCollaboration(tester, repo: _repo(pending()));

      for (final title in [
        '오퍼 수락됨',
        '결제 완료',
        '크리에이터 방문·촬영',
        '콘텐츠 게시',
        '7일 집계 후 정산',
      ]) {
        expect(find.text(title), findsOneWidget, reason: title);
      }
      expect(find.text('✓'), findsNWidgets(4));
      expect(find.text('5'), findsOneWidget);
      expect(find.text('6'), findsNothing);
    });

    testWidgets('does not overflow the box and the sheet at 1.3x text scale', (
      tester,
    ) async {
      await pumpStoreCollaboration(
        tester,
        repo: _repo(pending()),
        smallPhoneLargeText: true,
      );
      expect(tester.takeException(), isNull);

      await tester.ensureVisible(find.text('문제가 있어요'));
      await tester.tap(find.text('문제가 있어요'));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('운영팀에 알리기'), findsOneWidget);
    });
  });

  group('blog click pay', () {
    Collaboration blogCounting({
      bool? trackingLinkFound,
      ViewReportStatus? viewReportStatus,
    }) => collaboration(
      id: _id,
      storeName: '하루 한 컵',
      role: CollaborationRole.commissioner,
      stage: CollaborationStage.counting,
      now: StepKey.settle,
      submittedUrl: 'https://blog.naver.com/min_daily/223000000001',
      currentViews: 24,
      expectedRefund: 55200,
      countingEndsAt: DateTime.utc(2026, 11, 18, 12),
      trackingLinkFound: trackingLinkFound,
      viewReportStatus: viewReportStatus,
      terms: const OfferTerms(
        format: ContentFormat.blog,
        reward: Reward(
          voucher: Voucher(name: '식사권', value: 40000, people: 2),
          viewPay: ViewPay(ratePerThousand: 200, cap: 60000),
        ),
      ),
    );

    testWidgets('shows clicks instead of views and no tracking link card', (
      tester,
    ) async {
      await pumpStoreCollaboration(
        tester,
        repo: _repo(blogCounting(trackingLinkFound: true)),
      );

      expect(find.text('현재 클릭 수'), findsOneWidget);
      expect(find.text('24회 클릭'), findsOneWidget);
      expect(find.text('현재 조회수'), findsNothing);
      // 사장님은 링크를 복사할 일이 없다.
      expect(find.text('추적 링크'), findsNothing);
      expect(find.text('글에서 추적 링크를 찾지 못했어요'), findsNothing);
    });

    testWidgets('writes the report row in clicks', (tester) async {
      await pumpStoreCollaboration(
        tester,
        repo: _repo(
          blogCounting(
            trackingLinkFound: true,
            viewReportStatus: ViewReportStatus.counting,
          ),
        ),
      );

      expect(find.text('클릭 자료와 보상 계산 확인'), findsOneWidget);
      expect(find.text('조회 자료와 보상 계산 확인'), findsNothing);
      expect(find.bySemanticsLabel('클릭 자료와 보상 계산 확인, 집계 중'), findsOneWidget);
    });

    testWidgets('tells the store when the link is not in the post', (
      tester,
    ) async {
      await pumpStoreCollaboration(
        tester,
        repo: _repo(blogCounting(trackingLinkFound: false)),
      );

      expect(find.text('글에서 추적 링크를 찾지 못했어요'), findsOneWidget);
    });
  });
}

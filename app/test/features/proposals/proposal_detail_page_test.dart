import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/chat/domain/chat_repository.dart';
import 'package:cora/features/chat/domain/realtime_connection.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/instagram_connect/domain/instagram_connection.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/offers/domain/offer_view.dart';
import 'package:cora/features/payment/domain/payment_repository.dart';
import 'package:cora/features/proposals/domain/offer_version.dart';
import 'package:cora/features/proposals/domain/proposal.dart';
import 'package:cora/features/proposals/domain/proposal_repository.dart';
import 'package:cora/features/proposals/presentation/pages/proposal_detail_page.dart';
import 'package:cora/features/proposals/presentation/viewmodels/proposal_detail_view_model.dart';
import 'package:cora/features/proposals/presentation/widgets/cancel_offer_sheet.dart';
import 'package:cora/features/server_config/domain/server_config_repository.dart';
import 'package:flutter/widgets.dart' show SingleChildScrollView, SizedBox;
import 'package:flutter_riverpod/flutter_riverpod.dart' show ProviderScope;
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../chat/chat_fixtures.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../instagram_connect/fake_instagram_repository.dart';
import '../payment/fake_payment_repository.dart';
import '../server_config/fake_server_config_repository.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp;
import '../store_browse/fake_store_browse_repository.dart';
import '../store_home/fake_store_home_repository.dart';
import '../store_home/store_home_harness.dart';
import 'fake_counter_proposal_repository.dart';
import 'fake_proposal_repository.dart';

const _storeTerms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(
    voucher: Voucher(name: '식사권', value: 40000, people: 2),
    fixedCash: 30000,
    viewPay: ViewPay(ratePerThousand: 2000, cap: 60000),
  ),
);

OfferVersion _v1() => const OfferVersion(
  number: 1,
  authorParty: ProposalParty.store,
  terms: reelsTerms,
);

Future<void> _openStoreDetail(
  WidgetTester tester,
  FakeProposalRepository repo, {
  String id = 'p1',
  FakeStoreHomeRepository? home,
  List<Override> overrides = const [],
}) async {
  await pumpStoreHome(
    tester,
    home: home,
    overrides: [
      proposalRepositoryProvider.overrideWithValue(repo),
      paymentRepositoryProvider.overrideWithValue(FakePaymentRepository()),
      ...overrides,
    ],
  );
  routerOf(tester).push(AppRoutes.storeProposal(id));
  await tester.pumpAndSettle();
}

Future<void> _openCreatorDetail(
  WidgetTester tester,
  FakeProposalRepository repo, {
  FakeInstagramRepository? instagram,
  FakeStoreBrowseRepository? stores,
  FakeCounterProposalRepository? counter,
  FakeCollaborationRepository? collaborations,
  List<Override> overrides = const [],
}) async {
  await pumpCreatorApp(
    tester,
    collaborations: collaborations,
    instagram: instagram ?? FakeInstagramRepository(connection: _connected),
    stores: stores,
    counter: counter,
    overrides: [
      proposalRepositoryProvider.overrideWithValue(repo),
      ...overrides,
    ],
  );
  routerOf(tester).push(AppRoutes.creatorProposal('p1'));
  await tester.pumpAndSettle();
}

const _connected = InstagramConnection(handle: 'seoyun', followers: 1200);

FakeProposalRepository _repo(ProposalDetail detail) =>
    FakeProposalRepository(details: {detail.offerId: detail});

void main() {
  setUpAll(loadAppFonts);

  testWidgets('detail shows the F2 lines with the creator-only lines', (
    tester,
  ) async {
    await _openStoreDetail(tester, _repo(proposalDetail()));

    expect(find.text('판본 2'), findsOneWidget);
    expect(find.text('보낸 사람'), findsOneWidget);
    for (final text in [
      '모집',
      '한그릇 라멘',
      '결과물',
      '릴스 1편 · 30초 안팎',
      '제공 혜택',
      '식사권 40,000원 · 2인',
      '고정 현금',
      '없음',
      '조회수 수당',
      '1,000회당 2,000원 · 1인 최대 60,000원',
      '사용권',
      '가게 계정 재게시 3개월',
      '아이디어',
      '첫 숟가락을 클로즈업해요',
      '표현 원칙',
      '#손만나옴',
      '시리즈',
      '한 그릇 일기 · 30초 릴스 · 손 중심',
      '최대 현금 부담',
      '60,000원',
    ]) {
      expect(find.text(text), findsWidgets, reason: text);
    }
    // 사장님에게는 이용료 문장이 있다.
    expect(find.textContaining('이용료 6,000원은 별도예요.'), findsOneWidget);
    expect(find.textContaining('판본 2로 고정'), findsOneWidget);
  });

  testWidgets(
    'detail leaves the creator lines and the fee out for the creator',
    (tester) async {
      await _openCreatorDetail(
        tester,
        _repo(
          proposalDetail(
            myParty: ProposalParty.creator,
            latest: _v1(),
            group: ProposalGroup.waiting,
          ),
        ),
      );
      // 가게가 쓴 판본에는 아이디어·시리즈 줄이 없고, 크리에이터에게는 수수료 문장도 없다(P15).
      expect(find.text('아이디어'), findsNothing);
      expect(find.text('시리즈'), findsNothing);
      expect(find.text('받는 사람'), findsNothing);
      expect(find.text('보낸 사람'), findsOneWidget);
      expect(find.textContaining('이용료'), findsNothing);
      expect(find.textContaining('판본 1로 고정'), findsOneWidget);
    },
  );

  testWidgets('detail marks the rows that changed from the previous version', (
    tester,
  ) async {
    await _openStoreDetail(
      tester,
      _repo(
        proposalDetail(
          previous: const OfferVersion(
            number: 1,
            authorParty: ProposalParty.store,
            terms: _storeTerms,
          ),
          changed: {ProposalField.fixedCash, ProposalField.idea},
        ),
      ),
    );

    expect(find.text('바뀜'), findsNWidgets(3)); // 고정 현금, 아이디어, 최대 현금 부담
    expect(find.bySemanticsLabel(RegExp(r'^고정 현금, 없음, 바뀜$')), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp(r'^사용권, .*, 바뀜$')), findsNothing);
  });

  testWidgets(
    'marks the delivery date as changed when the new version moved it',
    (tester) async {
      await _openStoreDetail(
        tester,
        _repo(
          proposalDetail(
            latest: OfferVersion(
              number: 2,
              authorParty: ProposalParty.creator,
              terms: reelsTerms.withDeliveryDueDate(DateTime(2026, 12, 20)),
            ),
            previous: OfferVersion(
              number: 1,
              authorParty: ProposalParty.store,
              terms: reelsTerms.withDeliveryDueDate(DateTime(2026, 12, 15)),
            ),
            changed: {ProposalField.deliveryDueDate},
          ),
        ),
      );

      expect(find.text('납품일'), findsOneWidget);
      expect(find.text('12월 20일까지'), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp(r'^납품일, 12월 20일까지, 바뀜$')),
        findsOneWidget,
      );
      expect(find.text('바뀜'), findsOneWidget);
    },
  );

  testWidgets(
    'shows fourteen days after payment for a version without a date',
    (tester) async {
      await _openStoreDetail(tester, _repo(proposalDetail()));

      expect(
        find.bySemanticsLabel(RegExp(r'^납품일, 결제 후 14일 안$')),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'shows the server message when acceptance fails because the delivery date is too close',
    (tester) async {
      const message = '납품일이 너무 가까워 수락할 수 없어요. 날짜를 바꿔 다시 제안해 주세요.';
      final repo = _repo(
        proposalDetail(myParty: ProposalParty.creator, latest: _v1()),
      )..failAccept = const ProposalFailure(conflict: true, message: message);
      await _openCreatorDetail(tester, repo);

      await tester.tap(find.text('이 판본 수락'));
      await tester.pumpAndSettle();

      expect(find.text(message), findsOneWidget);
      expect(find.text('이미 처리된 제안이에요.'), findsNothing);
      // 새 판본을 낼 길이 그대로 열려 있다.
      expect(find.text('내 방식으로 제안'), findsOneWidget);
    },
  );

  testWidgets(
    'replying sends the previous version date with the next version',
    (tester) async {
      final repo = _repo(
        proposalDetail(
          latest: OfferVersion(
            number: 2,
            authorParty: ProposalParty.creator,
            terms: _storeTerms.withDeliveryDueDate(DateTime(2026, 12, 20)),
          ),
        ),
      );
      await _openStoreDetail(tester, repo);

      await tester.tap(find.text('고쳐서 다시 보내기'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('검토하고 보내기'));
      await tester.pumpAndSettle();
      expect(find.text('12월 20일까지'), findsOneWidget);
      await tester.tap(find.text('이 조건으로 보내기'));
      await tester.pumpAndSettle();

      expect(repo.replies.single.terms.deliveryDueDate, DateTime(2026, 12, 20));
    },
  );

  testWidgets('detail shows the owner three actions on their turn', (
    tester,
  ) async {
    await _openStoreDetail(tester, _repo(proposalDetail()));

    expect(find.text('이 판본 수락'), findsOneWidget);
    expect(find.text('고쳐서 다시 보내기'), findsOneWidget);
    expect(find.text('제안 종료'), findsOneWidget);
    expect(find.text('제안 취소'), findsNothing);
  });

  testWidgets('detail shows the creator three actions on their turn', (
    tester,
  ) async {
    await _openCreatorDetail(
      tester,
      _repo(proposalDetail(myParty: ProposalParty.creator, latest: _v1())),
    );

    expect(find.text('이 판본 수락'), findsOneWidget);
    expect(find.text('내 방식으로 제안'), findsOneWidget);
    expect(find.text('거절'), findsOneWidget);
    expect(find.textContaining('이용료'), findsNothing);
  });

  testWidgets('detail shows only cancel while waiting and nothing when ended', (
    tester,
  ) async {
    await _openStoreDetail(
      tester,
      _repo(proposalDetail(group: ProposalGroup.waiting)),
    );
    expect(find.text('제안 취소'), findsOneWidget);
    expect(find.text('이 판본 수락'), findsNothing);
    expect(find.text('제안 종료'), findsNothing);
  });

  testWidgets('detail shows no buttons for an ended proposal', (tester) async {
    await _openStoreDetail(
      tester,
      _repo(
        proposalDetail(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.ended,
          endReason: EndReason.terms,
        ),
      ),
    );
    expect(find.text('조건이 맞지 않아 종료'), findsOneWidget);
    for (final label in ['이 판본 수락', '고쳐서 다시 보내기', '제안 종료', '제안 취소']) {
      expect(find.text(label), findsNothing, reason: label);
    }
  });

  testWidgets('accepting as the owner opens the payment screen', (
    tester,
  ) async {
    final repo = _repo(proposalDetail());
    await _openStoreDetail(tester, repo);

    await tester.tap(find.text('이 판본 수락'));
    await tester.pumpAndSettle();

    expect(repo.accepted, [(offerId: 'p1', version: 2)]);
    expect(topPath(tester), AppRoutes.storePay('collab-1'));
  });

  testWidgets('accepting as the creator says so and opens the collaboration', (
    tester,
  ) async {
    final repo = _repo(
      proposalDetail(myParty: ProposalParty.creator, latest: _v1()),
    );
    await _openCreatorDetail(tester, repo);

    await tester.tap(find.text('이 판본 수락'));
    await tester.pumpAndSettle();
    expect(find.text('수락했어요.'), findsOneWidget);
    expect(find.text('광고주가 결제하면 알려드릴게요.'), findsOneWidget);

    await tester.tap(find.text('확인'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorCollaboration('collab-1'));
  });

  testWidgets('the accepted note shows only to the creator', (tester) async {
    // 광고주가 수락하면 결제 화면으로 가고 안내를 띄우지 않는다. 그래서 안내 문구는 크리에이터에게만 보이고
    // 상대(광고주)를 3인칭으로 부른다.
    final owner = _repo(proposalDetail());
    await _openStoreDetail(tester, owner);
    await tester.tap(find.text('이 판본 수락'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.storePay('collab-1'));
    expect(find.text('수락했어요.'), findsNothing);
    expect(find.text('광고주가 결제하면 알려드릴게요.'), findsNothing);
    expect(find.text('사장님이 결제하면 알려드릴게요.'), findsNothing);

    // 광고주 앱을 내리고(덮어쓰기 값이 다른 ProviderScope를 새로 띄우려면) 크리에이터 앱을 띄운다.
    await tester.pumpWidget(const SizedBox());
    final creator = _repo(
      proposalDetail(myParty: ProposalParty.creator, latest: _v1()),
    );
    await _openCreatorDetail(tester, creator);
    await tester.tap(find.text('이 판본 수락'));
    await tester.pumpAndSettle();
    expect(find.text('수락했어요.'), findsOneWidget);
    expect(find.text('광고주가 결제하면 알려드릴게요.'), findsOneWidget);
  });

  testWidgets('ending asks for one of four reasons', (tester) async {
    final repo = _repo(proposalDetail());
    await _openStoreDetail(tester, repo);

    await tester.tap(find.text('제안 종료'));
    await tester.pumpAndSettle();
    for (final reason in [
      '일정이 맞지 않아요',
      '조건이 맞지 않아요',
      '다른 분과 진행해요',
      '이유 없이 종료',
    ]) {
      expect(find.text(reason), findsOneWidget, reason: reason);
    }
    expect(repo.endedWith, isEmpty);

    repo.afterChange = (id) => repo.details[id] = proposalDetail(
      group: ProposalGroup.ended,
      endKind: ProposalEndKind.ended,
      endReason: EndReason.otherPartner,
    );
    await tester.tap(find.text('다른 분과 진행해요'));
    await tester.pumpAndSettle();

    expect(repo.endedWith, [(offerId: 'p1', reason: EndReason.otherPartner)]);
    expect(find.text('다른 분과 진행해 종료'), findsOneWidget);
    expect(find.text('제안 종료'), findsNothing);
  });

  testWidgets('the creator declines with a reason', (tester) async {
    final repo = _repo(
      proposalDetail(myParty: ProposalParty.creator, latest: _v1()),
    );
    await _openCreatorDetail(tester, repo);
    await tester.tap(find.text('거절'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('일정이 맞지 않아요'));
    await tester.pumpAndSettle();
    expect(repo.endedWith, [(offerId: 'p1', reason: EndReason.schedule)]);
  });

  testWidgets('a waiting owner cancels with a reason', (tester) async {
    final repo = _repo(proposalDetail(group: ProposalGroup.waiting));
    await _openStoreDetail(tester, repo);
    await tester.tap(find.text('제안 취소'));
    await tester.pumpAndSettle();
    expect(find.text('이유를 고르면 바로 끝나요. 끝난 제안은 되돌릴 수 없어요.'), findsOneWidget);
    await tester.tap(find.text('조건이 맞지 않아요'));
    await tester.pumpAndSettle();
    expect(repo.endedWith, [(offerId: 'p1', reason: EndReason.terms)]);
  });

  testWidgets('ending a proposal makes the store home read its numbers again', (
    tester,
  ) async {
    // 홈의 `새 지원` 숫자와 제안 상세가 찾는 결제 남은 날이 제안이 끝나면 낡는다.
    final home = FakeStoreHomeRepository();
    final repo = _repo(proposalDetail(group: ProposalGroup.waiting));
    await _openStoreDetail(tester, repo, home: home);
    final before = home.fetchCalls;
    await tester.tap(find.text('제안 취소'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('조건이 맞지 않아요'));
    await tester.pumpAndSettle();
    expect(repo.endedWith, [(offerId: 'p1', reason: EndReason.terms)]);
    expect(home.fetchCalls, greaterThan(before));
  });

  group('agreed proposal', () {
    ProposalDetail agreed({ProposalParty party = ProposalParty.store}) =>
        proposalDetail(
          myParty: party,
          group: ProposalGroup.ended,
          status: OfferView.accepted,
          endKind: ProposalEndKind.agreed,
          collaborationId: 'col-1',
        );

    List<Override> collab(CollaborationStage stage) => [
      collaborationRepositoryProvider.overrideWithValue(
        FakeCollaborationRepository(
          active: [collaboration(id: 'col-1', stage: stage)],
        ),
      ),
    ];

    testWidgets('the owner can cancel an accepted offer before paying', (
      tester,
    ) async {
      final repo = _repo(agreed());
      repo.afterChange = (id) => repo.details[id] = proposalDetail(
        group: ProposalGroup.ended,
        status: OfferView.cancelled,
        endKind: ProposalEndKind.ended,
      );
      await _openStoreDetail(
        tester,
        repo,
        overrides: collab(CollaborationStage.awaitingPayment),
      );

      expect(find.text('합의 완료 · 계약으로 이동'), findsOneWidget);
      await tester.tap(find.text('오퍼 취소'));
      await tester.pumpAndSettle();
      // 옛 취소 시트 그대로: 조건 요약과 `오퍼 취소`, 누르면 확인 단계.
      expect(find.text('하루 한 컵에게 보낸 오퍼'), findsOneWidget);
      expect(find.text('수락함, 결제를 기다려요'), findsOneWidget);
      expect(find.text('릴스 1편'), findsOneWidget);
      await tester.tap(find.text('오퍼 취소').last);
      await tester.pumpAndSettle();
      expect(find.text('이 오퍼를 취소할까요?'), findsOneWidget);
      expect(find.text('그대로 두기'), findsOneWidget);
      expect(repo.cancelled, isEmpty);

      await tester.tap(find.text('취소하기'));
      await tester.pumpAndSettle();
      expect(repo.cancelled, ['p1']);
      expect(find.text('이 오퍼를 취소할까요?'), findsNothing);
      expect(find.text('오퍼 취소'), findsNothing);
      expect(find.text('종료'), findsOneWidget);
    });

    testWidgets('the cancel sheet status line says how many days are left', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(agreed()),
        home: FakeStoreHomeRepository(
          sent: [
            sentOffer(
              id: 'p1',
              view: OfferView.accepted,
              collaborationId: 'col-1',
              paymentDaysLeft: 3,
            ),
          ],
        ),
        overrides: collab(CollaborationStage.awaitingPayment),
      );

      await tester.tap(find.text('오퍼 취소'));
      await tester.pumpAndSettle();

      expect(find.text('수락함, 결제를 기다려요 · 3일 남음'), findsOneWidget);
    });

    testWidgets(
      'the agreed line is not pressable once the contract is cancelled',
      (tester) async {
        await _openStoreDetail(
          tester,
          _repo(agreed()),
          overrides: collab(CollaborationStage.cancelled),
        );

        expect(find.text('합의 완료 · 계약으로 이동'), findsOneWidget);
        expect(find.text('›'), findsNothing);
        await tester.tap(find.text('합의 완료 · 계약으로 이동'));
        await tester.pumpAndSettle();
        expect(topPath(tester), AppRoutes.storeProposal('p1'));
        // 취소한 계약에는 오퍼 취소도 없다.
        expect(find.text('오퍼 취소'), findsNothing);
      },
    );

    testWidgets('keeps the offer when the owner backs out', (tester) async {
      final repo = _repo(agreed());
      await _openStoreDetail(
        tester,
        repo,
        overrides: collab(CollaborationStage.awaitingPayment),
      );
      await tester.tap(find.text('오퍼 취소'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('오퍼 취소').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('그대로 두기'));
      await tester.pumpAndSettle();
      expect(repo.cancelled, isEmpty);
      expect(find.text('이 오퍼를 취소할까요?'), findsNothing);
      expect(find.text('오퍼 취소'), findsOneWidget);
    });

    testWidgets(
      'toasts when the offer was already handled or cancelling fails',
      (tester) async {
        final repo = _repo(agreed())
          ..failCancel = const ProposalFailure(conflict: true);
        await _openStoreDetail(
          tester,
          repo,
          overrides: collab(CollaborationStage.awaitingPayment),
        );
        Future<void> tryCancel() async {
          await tester.tap(find.text('취소하기'));
          await tester.pumpAndSettle();
        }

        await tester.tap(find.text('오퍼 취소'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('오퍼 취소').last);
        await tester.pumpAndSettle();
        await tryCancel();
        // 시트가 열린 채 그 위에 토스트로 뜨고, 시트 안에는 문구가 남지 않는다.
        expect(find.text('이미 처리된 오퍼예요.'), findsOneWidget);
        expect(
          find.descendant(
            of: find.byType(CancelOfferSheet),
            matching: find.text('이미 처리된 오퍼예요.'),
          ),
          findsNothing,
        );
        expect(find.text('이 오퍼를 취소할까요?'), findsOneWidget);

        // 토스트가 단추를 덮고 있으니 사라진 뒤에 다시 누른다.
        await tester.pump(const Duration(seconds: 4));
        expect(find.text('이미 처리된 오퍼예요.'), findsNothing);
        await tryCancel();
        expect(find.text('이미 처리된 오퍼예요.'), findsOneWidget);
        await tester.pump(const Duration(seconds: 4));

        repo.failCancel = const ProposalFailure();
        await tryCancel();
        expect(find.text('취소하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
        await tester.pump(const Duration(seconds: 4));
      },
    );

    testWidgets('there is no cancel once paid, and none for the creator', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(agreed()),
        overrides: collab(CollaborationStage.funded),
      );
      expect(find.text('오퍼 취소'), findsNothing);
      expect(find.text('합의 완료 · 계약으로 이동'), findsOneWidget);
    });

    testWidgets('the creator sees no cancel before payment either', (
      tester,
    ) async {
      await _openCreatorDetail(
        tester,
        _repo(agreed(party: ProposalParty.creator)),
        collaborations: FakeCollaborationRepository(
          active: [
            collaboration(
              id: 'col-1',
              stage: CollaborationStage.awaitingPayment,
            ),
          ],
        ),
      );
      expect(find.text('오퍼 취소'), findsNothing);
    });

    testWidgets(
      'the agreed line opens payment before paying and progress after',
      (tester) async {
        await _openStoreDetail(
          tester,
          _repo(agreed()),
          overrides: collab(CollaborationStage.awaitingPayment),
        );
        await tester.tap(find.text('합의 완료 · 계약으로 이동'));
        await tester.pumpAndSettle();
        expect(topPath(tester), AppRoutes.storePay('col-1'));
      },
    );

    testWidgets('the agreed line opens the progress screen once paid', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(agreed()),
        overrides: collab(CollaborationStage.funded),
      );
      await tester.tap(find.text('합의 완료 · 계약으로 이동'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.storeCollaboration('col-1'));
    });

    testWidgets('the agreed line opens the collaboration for the creator', (
      tester,
    ) async {
      await _openCreatorDetail(
        tester,
        _repo(agreed(party: ProposalParty.creator)),
      );
      await tester.tap(find.text('합의 완료 · 계약으로 이동'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.creatorCollaboration('col-1'));
    });
  });

  testWidgets('shows the server message when ending fails', (tester) async {
    final repo = _repo(proposalDetail())
      ..failEnd = const ProposalFailure(message: '이미 끝난 제안이에요.');
    await _openStoreDetail(tester, repo);
    await tester.tap(find.text('제안 종료'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('이유 없이 종료'));
    await tester.pumpAndSettle();
    expect(find.text('이미 끝난 제안이에요.'), findsOneWidget);
    expect(find.text('제안 종료'), findsOneWidget);
  });

  testWidgets(
    'replying opens F1 with the latest terms and sends the next version',
    (tester) async {
      final repo = _repo(
        proposalDetail(
          latest: const OfferVersion(
            number: 2,
            authorParty: ProposalParty.creator,
            terms: _storeTerms,
            idea: '아이디어',
          ),
        ),
      );
      await _openStoreDetail(tester, repo);

      await tester.tap(find.text('고쳐서 다시 보내기'));
      await tester.pumpAndSettle();
      // F1은 최신 판본의 조건에서 시작한다: 고정 현금 3만 원 + 상한 6만 원 = 최대 현금 부담 90,000원.
      expect(find.text('보상을 정해요.'), findsOneWidget);
      expect(find.text('90,000원'), findsOneWidget);

      await tester.tap(find.text('검토하고 보내기'));
      await tester.pumpAndSettle();
      expect(find.textContaining('판본 3으로 고정되고'), findsOneWidget);
      expect(find.text('하루 한 컵'), findsWidgets);

      await tester.tap(find.text('이 조건으로 보내기'));
      await tester.pumpAndSettle();

      expect(repo.replies, hasLength(1));
      expect(repo.replies.single.offerId, 'p1');
      expect(repo.replies.single.terms.reward.fixedCash, 30000);
      expect(repo.replies.single.terms.format, ContentFormat.reels);
      expect(topPath(tester), AppRoutes.storeProposals);
      expect(find.text('제안을 보냈어요.'), findsOneWidget);
    },
  );

  testWidgets('shows the F2 failure message when replying fails', (
    tester,
  ) async {
    final repo = _repo(proposalDetail())
      ..failReply = const ProposalFailure(conflict: true);
    await _openStoreDetail(tester, repo);
    await tester.tap(find.text('고쳐서 다시 보내기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('검토하고 보내기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('이 조건으로 보내기'));
    await tester.pumpAndSettle();
    expect(find.text('이미 처리된 제안이에요.'), findsOneWidget);
    expect(find.text('이 조건으로 보내기'), findsOneWidget);
  });

  testWidgets(
    'shows the stale version state when the other party sent a newer one',
    (tester) async {
      final repo = _repo(proposalDetail())
        ..failAccept = const ProposalFailure(staleVersion: 3);
      await _openStoreDetail(tester, repo);

      await tester.tap(find.text('이 판본 수락'));
      await tester.pumpAndSettle();
      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('이전 판본이라 수락할 수 없어요'), findsOneWidget);
      expect(find.text('판본 3 보기'), findsOneWidget);

      repo
        ..failAccept = null
        ..details['p1'] = proposalDetail(
          latest: const OfferVersion(
            number: 3,
            authorParty: ProposalParty.creator,
            terms: reelsTerms,
          ),
        );
      await tester.tap(find.text('판본 3 보기'));
      await tester.pumpAndSettle();
      expect(find.text('판본 3'), findsOneWidget);
      expect(find.text('이 판본 수락'), findsOneWidget);
    },
  );

  testWidgets('asks a creator without instagram to connect before accepting', (
    tester,
  ) async {
    final repo = _repo(
      proposalDetail(
        myParty: ProposalParty.creator,
        latest: _v1(),
        needsInstagram: true,
      ),
    );
    await _openCreatorDetail(
      tester,
      repo,
      instagram: FakeInstagramRepository(),
    );

    expect(find.text('인스타그램을 연동하면 수락할 수 있어요'), findsOneWidget);
    expect(find.text('연동하기'), findsOneWidget);
    expect(find.text('이 판본 수락'), findsNothing);
  });

  testWidgets('the creator counters through F6 from the detail', (
    tester,
  ) async {
    final repo = _repo(
      proposalDetail(myParty: ProposalParty.creator, latest: _v1()),
    );
    await _openCreatorDetail(tester, repo);
    await tester.tap(find.text('내 방식으로 제안'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorStoreProposal('1'));
  });

  group('chat button', () {
    List<Override> chatOverrides() => [
      chatRepositoryProvider.overrideWithValue(
        FakeChatRepository(
          details: {'room-1': offerRoomDetail(id: 'room-1', offerId: 'p1')},
          messages: {'room-1': []},
        ),
      ),
      realtimeConnectionProvider.overrideWithValue(FakeRealtimeConnection()),
    ];

    testWidgets('opens the offer room from the proposal detail', (
      tester,
    ) async {
      final repo = _repo(proposalDetail());
      await _openStoreDetail(tester, repo, overrides: chatOverrides());

      // 대화하기는 응답 버튼과 함께 첫 화면에 있다.
      expect(find.text('대화하기'), findsOneWidget);
      expect(find.text('이 판본 수락').hitTestable(), findsOneWidget);
      expect(find.text('제안 종료').hitTestable(), findsOneWidget);

      await tester.tap(find.text('대화하기'));
      await tester.pumpAndSettle();

      expect(repo.openedConversations, ['p1']);
      expect(topPath(tester), AppRoutes.chat('room-1'));
      expect(find.text('제안 보기'), findsOneWidget);
    });

    testWidgets('the creator opens the room of a waiting proposal', (
      tester,
    ) async {
      final repo = _repo(
        proposalDetail(
          myParty: ProposalParty.creator,
          latest: _v1(),
          group: ProposalGroup.waiting,
        ),
      )..conversationId = 'room-1';
      await _openCreatorDetail(tester, repo, overrides: chatOverrides());

      await tester.tap(find.text('대화하기'));
      await tester.pumpAndSettle();

      expect(repo.openedConversations, ['p1']);
      expect(topPath(tester), AppRoutes.chat('room-1'));
    });

    testWidgets('an ended proposal still opens its room', (tester) async {
      final repo = _repo(
        proposalDetail(
          group: ProposalGroup.ended,
          status: OfferView.expired,
          endKind: ProposalEndKind.expired,
        ),
      );
      await _openStoreDetail(tester, repo, overrides: chatOverrides());

      await tester.tap(find.text('대화하기'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.chat('room-1'));
    });

    testWidgets('stays and says so when the room cannot be opened', (
      tester,
    ) async {
      final repo = _repo(proposalDetail())
        ..failOpenConversation = const ProposalFailure();
      await _openStoreDetail(tester, repo, overrides: chatOverrides());

      await tester.tap(find.text('대화하기'));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.storeProposal('p1'));
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    });
  });

  testWidgets('shows not found for a proposal that is not mine', (
    tester,
  ) async {
    await _openStoreDetail(tester, FakeProposalRepository(), id: 'nope');
    expect(find.text('제안을 찾을 수 없어요.'), findsOneWidget);
  });

  group('collaboration disclaimer', () {
    Finder disclaimer() => find.text(sampleDisclaimer);

    /// 면책 줄이 스크롤 영역이 아니라 아래에 붙은 버튼 묶음에서 [button] 바로 위에 있다.
    void expectRightAbove(WidgetTester tester, String button) {
      expect(disclaimer(), findsOneWidget);
      expect(
        find.ancestor(
          of: disclaimer(),
          matching: find.byType(SingleChildScrollView),
        ),
        findsNothing,
      );
      final gap =
          tester.getTopLeft(find.text(button)).dy -
          tester.getBottomLeft(disclaimer()).dy;
      expect(gap, inInclusiveRange(0, 40), reason: button);
    }

    testWidgets(
      'shows the server disclaimer above the accept button and the pay button',
      (tester) async {
        await _openStoreDetail(tester, _repo(proposalDetail()));
        expectRightAbove(tester, '이 판본 수락');

        await tester.tap(find.text('이 판본 수락'));
        await tester.pumpAndSettle();

        expect(topPath(tester), AppRoutes.storePay('collab-1'));
        expectRightAbove(tester, '결제하고 보관 맡기기');
      },
    );

    testWidgets('puts the disclaimer above a status message too', (
      tester,
    ) async {
      // A8과 같은 순서: 면책 줄 → 상태 문구 → 버튼. 상태 문구는 그 문구가 말하는 버튼에 붙어 있다.
      final repo = _repo(proposalDetail())
        ..failEnd = const ProposalFailure(message: '이미 끝난 제안이에요.');
      await _openStoreDetail(tester, repo);
      await tester.tap(find.text('제안 종료'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('이유 없이 종료'));
      await tester.pumpAndSettle();

      final notice = find.text('이미 끝난 제안이에요.');
      expect(notice, findsOneWidget);
      expect(
        tester.getBottomLeft(disclaimer()).dy,
        lessThanOrEqualTo(tester.getTopLeft(notice).dy),
      );
      expect(
        tester.getBottomLeft(notice).dy,
        lessThanOrEqualTo(tester.getTopLeft(find.text('이 판본 수락')).dy),
      );
    });

    testWidgets('shows it to the creator above the accept button too', (
      tester,
    ) async {
      await _openCreatorDetail(
        tester,
        _repo(proposalDetail(myParty: ProposalParty.creator, latest: _v1())),
      );
      expectRightAbove(tester, '이 판본 수락');
    });

    testWidgets('hides the line when the config has no disclaimer', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(proposalDetail()),
        overrides: [
          serverConfigRepositoryProvider.overrideWithValue(
            FakeServerConfigRepository(config: sampleConfigWithoutDisclaimer),
          ),
        ],
      );
      expect(disclaimer(), findsNothing);
      expect(find.text('이 판본 수락'), findsOneWidget);

      await tester.tap(find.text('이 판본 수락'));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.storePay('collab-1'));
      expect(find.textContaining('이용약관'), findsNothing);
      expect(find.text('결제하고 보관 맡기기'), findsOneWidget);
    });

    testWidgets('hides the line and keeps the buttons when the config fails', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(proposalDetail()),
        overrides: [
          serverConfigRepositoryProvider.overrideWithValue(
            FakeServerConfigRepository()..fail = true,
          ),
        ],
      );
      expect(disclaimer(), findsNothing);
      expect(find.text('이 판본 수락'), findsOneWidget);
      expect(find.text('제안 종료'), findsOneWidget);
    });

    testWidgets('leaves it out when there is nothing to accept', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(proposalDetail(group: ProposalGroup.waiting)),
      );
      expect(find.text('제안 취소'), findsOneWidget);
      expect(disclaimer(), findsNothing);
    });

    testWidgets('keeps accept and end on the first screen at 1.3x text', (
      tester,
    ) async {
      await pumpStoreHome(
        tester,
        smallPhoneLargeText: true,
        overrides: [
          proposalRepositoryProvider.overrideWithValue(_repo(proposalDetail())),
        ],
      );
      routerOf(tester).push(AppRoutes.storeProposal('p1'));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(disclaimer(), findsOneWidget);
      expect(find.text('이 판본 수락').hitTestable(), findsOneWidget);
      expect(find.text('고쳐서 다시 보내기').hitTestable(), findsOneWidget);
      expect(find.text('제안 종료').hitTestable(), findsOneWidget);
    });
  });

  testWidgets('detail does not overflow at 1.3x text scale', (tester) async {
    await pumpStoreHome(
      tester,
      smallPhoneLargeText: true,
      overrides: [
        proposalRepositoryProvider.overrideWithValue(_repo(proposalDetail())),
      ],
    );
    routerOf(tester).push(AppRoutes.storeProposal('p1'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('이 판본 수락'), findsOneWidget);
    expect(find.text('대화하기'), findsOneWidget);
    expect(find.text('제안 종료').hitTestable(), findsOneWidget);
  });

  group('seen by the counterpart', () {
    /// 화면을 다시 그리지 않고 상세를 서버에서 다시 읽게 한다(다른 화면에서 돌아오거나 새 판본 알림을 받은 때처럼).
    Future<void> reload(WidgetTester tester) async {
      final container = ProviderScope.containerOf(
        tester.element(find.byType(ProposalDetailPage)),
      );
      await container
          .read(proposalDetailViewModelProvider('p1').notifier)
          .reload();
      await tester.pumpAndSettle();
    }

    testWidgets(
      'tells the server once when the recipient opens the latest version',
      (tester) async {
        // 사장님 차례: 크리에이터가 쓴 판본 2가 최신이다.
        final repo = _repo(proposalDetail());
        await _openStoreDetail(tester, repo);
        expect(repo.seen, [(offerId: 'p1', version: 2)]);

        await reload(tester);
        await tester.pumpAndSettle();
        expect(repo.seen, [(offerId: 'p1', version: 2)]);

        // 크리에이터가 판본 3을 또 보내면 그 판본도 한 번 알린다.
        repo.details = {
          'p1': proposalDetail(
            latest: const OfferVersion(
              number: 3,
              authorParty: ProposalParty.creator,
              terms: reelsTerms,
            ),
          ),
        };
        await reload(tester);
        expect(repo.seen, [
          (offerId: 'p1', version: 2),
          (offerId: 'p1', version: 3),
        ]);
      },
    );

    testWidgets('does not tell the server when the author opens the proposal', (
      tester,
    ) async {
      final repo = _repo(
        proposalDetail(group: ProposalGroup.waiting, latest: _v1()),
      );
      await _openStoreDetail(tester, repo);
      await reload(tester);
      expect(repo.seen, isEmpty);
    });

    testWidgets('does not tell the server about an ended proposal', (
      tester,
    ) async {
      final repo = _repo(
        proposalDetail(
          myParty: ProposalParty.creator,
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.ended,
          endReason: EndReason.terms,
          latest: _v1(),
        ),
      );
      await _openCreatorDetail(tester, repo);
      expect(repo.seen, isEmpty);
    });

    testWidgets('keeps the screen working when the seen call fails', (
      tester,
    ) async {
      final repo = _repo(
        proposalDetail(myParty: ProposalParty.creator, latest: _v1()),
      )..failSeen = const ProposalFailure();
      await _openCreatorDetail(tester, repo);

      expect(repo.seen, [(offerId: 'p1', version: 1)]);
      expect(tester.takeException(), isNull);
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsNothing);
      expect(find.text('판본 1'), findsOneWidget);

      await tester.tap(find.text('이 판본 수락'));
      await tester.pumpAndSettle();
      expect(repo.accepted, [(offerId: 'p1', version: 1)]);
      expect(find.text('수락했어요.'), findsOneWidget);
    });

    testWidgets('shows the sender when the other side saw the latest version', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(
          proposalDetail(
            group: ProposalGroup.waiting,
            latest: _v1(),
            seenAt: DateTime.utc(2026, 11, 26, 5, 30),
          ),
        ),
      );
      expect(find.text('상대가 봤어요 · 11월 26일 14:30'), findsOneWidget);
      expect(find.text('제안 취소'), findsOneWidget);
    });

    testWidgets('shows no seen line once the proposal ended', (tester) async {
      await _openStoreDetail(
        tester,
        _repo(
          proposalDetail(
            group: ProposalGroup.ended,
            endKind: ProposalEndKind.ended,
            latest: _v1(),
            seenAt: DateTime.utc(2026, 11, 26, 5, 30),
          ),
        ),
      );
      expect(find.textContaining('상대가 봤어요'), findsNothing);
      expect(find.text('종료'), findsOneWidget);
    });

    testWidgets('tells the blocker that the block ended the proposal', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(
          proposalDetail(
            group: ProposalGroup.ended,
            endKind: ProposalEndKind.ended,
            endedByMyBlock: true,
            latest: _v1(),
          ),
        ),
      );
      expect(find.text('차단해서 종료'), findsOneWidget);
    });
  });
}

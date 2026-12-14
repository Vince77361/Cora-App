import 'dart:convert';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/instagram_connect/domain/instagram_connection.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/offers/domain/offer_kind.dart';
import 'package:cora/features/payment/domain/payment_repository.dart';
import 'package:cora/features/proposals/data/api_proposal_repository.dart';
import 'package:cora/features/proposals/domain/offer_version.dart';
import 'package:cora/features/proposals/domain/proposal.dart';
import 'package:cora/features/proposals/domain/proposal_repository.dart';
import 'package:cora/features/proposals/presentation/proposal_text.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../instagram_connect/fake_instagram_repository.dart';
import '../payment/fake_payment_repository.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp;
import '../store_home/store_home_harness.dart';
import 'fake_proposal_repository.dart';

/// 광고주가 보낸 입찰(판본 1). 입찰은 새 판본을 받지 않으므로 늘 판본 1이다.
const _bidVersion = OfferVersion(
  number: 1,
  authorParty: ProposalParty.store,
  terms: reelsTerms,
);

FakeProposalRepository _repo(ProposalDetail detail) =>
    FakeProposalRepository(details: {detail.offerId: detail});

Future<void> _openCreatorDetail(
  WidgetTester tester,
  FakeProposalRepository repo,
) async {
  await pumpCreatorApp(
    tester,
    instagram: FakeInstagramRepository(
      connection: const InstagramConnection(handle: 'seoyun', followers: 1200),
    ),
    overrides: [proposalRepositoryProvider.overrideWithValue(repo)],
  );
  routerOf(tester).push(AppRoutes.creatorProposal('p1'));
  await tester.pumpAndSettle();
}

Future<void> _openStoreDetail(
  WidgetTester tester,
  FakeProposalRepository repo,
) async {
  await pumpStoreHome(
    tester,
    overrides: [
      proposalRepositoryProvider.overrideWithValue(repo),
      paymentRepositoryProvider.overrideWithValue(FakePaymentRepository()),
    ],
  );
  routerOf(tester).push(AppRoutes.storeProposal('p1'));
  await tester.pumpAndSettle();
}

api.ProposalRowModel _rowModel(api.OfferKind kind) => api.ProposalRowModel(
  collaborationId: null,
  counter: false,
  counterpart: api.ProposalCounterpartModel(name: '서윤', photoUrl: null),
  daysLeft: 2,
  endKind: null,
  endReason: null,
  format: api.ContentFormat.REELS,
  group: api.ProposalGroup.WAITING,
  initiatedBy: api.OfferParty.STORE,
  kind: kind,
  offerId: 'o1',
  pieces: 1,
  seenAt: null,
  seenByCounterpart: false,
  version: 1,
);

api.ProposalDetailModel _detailModel(api.OfferKind kind) =>
    api.ProposalDetailModel(
      changed: const [],
      collaborationId: null,
      counterpart: api.ProposalPersonModel(
        name: '서윤',
        photoUrl: null,
        userId: 'u1',
      ),
      endKind: null,
      endReason: null,
      expiresAt: DateTime.utc(2026, 12, 3),
      feeRate: 10,
      group: api.ProposalGroup.MY_TURN,
      latest: api.OfferVersionModel(
        authorParty: api.OfferParty.STORE,
        createdAt: DateTime.utc(2026, 12, 1),
        deliveryDueDate: null,
        idea: null,
        number: 1,
        series: null,
        terms: api.OfferTermsModel(
          countUnit: api.CountUnit.VIEW,
          fixedCash: 0,
          format: api.ContentFormat.REELS,
          maxCashBurden: 50000,
          perViewCap: 50000,
          pieces: 1,
          settlementMethod: api.SettlementMethod.PER_VIEW,
          usageRights: api.UsageRights.STORE_REPOST_3M,
          viewRatePerThousand: 2000,
          voucherName: null,
          voucherPeople: null,
          voucherValue: null,
        ),
      ),
      kind: kind,
      myParty: api.OfferParty.CREATOR,
      needsInstagram: false,
      requiredConnection: null,
      offerId: 'o1',
      previous: null,
      seenAt: null,
      seenByCounterpart: false,
      status: api.OfferView.WAITING,
      store: api.ProposalStoreModel(
        id: 's1',
        name: '한그릇 라멘',
        recruitLine: null,
      ),
    );

void main() {
  setUpAll(loadAppFonts);

  group('proposal detail of a bid', () {
    testWidgets('hides counter proposal on a bid detail', (tester) async {
      final repo = _repo(
        proposalDetail(
          myParty: ProposalParty.creator,
          latest: _bidVersion,
          kind: OfferKind.bid,
        ),
      );
      await _openCreatorDetail(tester, repo);

      expect(find.text('이 판본 수락'), findsOneWidget);
      expect(find.text('내 방식으로 제안'), findsNothing);
      // 거절은 그대로 남고, 같은 사유 시트로 끝낸다.
      await tester.tap(find.text('거절'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('일정이 맞지 않아요'));
      await tester.pumpAndSettle();
      expect(repo.endedWith, [(offerId: 'p1', reason: EndReason.schedule)]);
    });

    testWidgets('keeps counter proposal on a standard detail', (tester) async {
      await _openCreatorDetail(
        tester,
        _repo(
          proposalDetail(myParty: ProposalParty.creator, latest: _bidVersion),
        ),
      );

      expect(find.text('내 방식으로 제안'), findsOneWidget);
    });

    testWidgets('hides the owner new version button on a bid detail', (
      tester,
    ) async {
      await _openStoreDetail(
        tester,
        _repo(proposalDetail(kind: OfferKind.bid)),
      );

      expect(find.text('이 판본 수락'), findsOneWidget);
      expect(find.text('고쳐서 다시 보내기'), findsNothing);
      expect(find.text('제안 종료'), findsOneWidget);
    });
  });

  group('proposals list', () {
    test('prefixes a bid row subtitle in every group', () {
      expect(
        rowSubtitle(
          proposalRow(
            kind: OfferKind.bid,
            group: ProposalGroup.waiting,
            counter: false,
            version: 1,
            daysLeft: 2,
            format: ContentFormat.reels,
          ),
        ),
        '빠른 입찰 · 판본 1 · 릴스 1편 · 2일 안에 답이 와요',
      );
      expect(
        rowSubtitle(
          proposalRow(
            kind: OfferKind.bid,
            group: ProposalGroup.ended,
            endKind: ProposalEndKind.expired,
          ),
        ),
        '빠른 입찰 · 기한이 지나 종료',
      );
      // 보통 오퍼에는 붙지 않는다.
      expect(rowSubtitle(proposalRow()), '역제안 · 판본 2 · 카드뉴스 1편');
    });

    testWidgets('prefixes a bid row in the proposals list', (tester) async {
      await pumpStoreHome(
        tester,
        overrides: [
          proposalRepositoryProvider.overrideWithValue(
            FakeProposalRepository(
              active: [
                proposalRow(
                  offerId: 'b1',
                  name: '서윤',
                  kind: OfferKind.bid,
                  group: ProposalGroup.waiting,
                  counter: false,
                  version: 1,
                  daysLeft: 2,
                  format: ContentFormat.reels,
                ),
                proposalRow(
                  offerId: 's1',
                  name: '민의 옷장 기록',
                  group: ProposalGroup.waiting,
                  counter: false,
                  version: 1,
                  daysLeft: 1,
                  format: ContentFormat.reels,
                ),
              ],
            ),
          ),
        ],
      );
      routerOf(tester).push(AppRoutes.storeProposals);
      await tester.pumpAndSettle();

      expect(find.text('빠른 입찰 · 판본 1 · 릴스 1편 · 2일 안에 답이 와요'), findsOneWidget);
      expect(find.text('판본 1 · 릴스 1편 · 1일 안에 답이 와요'), findsOneWidget);
    });
  });

  group('wire mapping', () {
    test('reads the kind of a proposal row', () {
      expect(
        ApiProposalRepository.rowFromWire(_rowModel(api.OfferKind.BID)).kind,
        OfferKind.bid,
      );
      expect(
        ApiProposalRepository.rowFromWire(
          _rowModel(api.OfferKind.STANDARD),
        ).kind,
        OfferKind.standard,
      );
    });

    test('reads the kind of a proposal detail', () async {
      ApiProposalRepository repo(api.OfferKind kind) => ApiProposalRepository(
        api.ApiClient(basePath: 'http://127.0.0.1:3000')
          ..client = (FakeHttpClient()
            ..body = jsonEncode(_detailModel(kind).toJson())),
      );

      expect(
        (await repo(api.OfferKind.BID).fetchDetail('o1')).kind,
        OfferKind.bid,
      );
      expect(
        (await repo(api.OfferKind.STANDARD).fetchDetail('o1')).kind,
        OfferKind.standard,
      );
    });
  });
}

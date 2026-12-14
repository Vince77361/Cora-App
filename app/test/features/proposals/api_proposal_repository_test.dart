import 'dart:convert';

import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/proposals/data/api_proposal_repository.dart';
import 'package:cora/features/proposals/domain/proposal.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiProposalRepository _repo(FakeHttpClient fake) => ApiProposalRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

const _terms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(voucher: Voucher(name: '식사권', value: 40000, people: 2)),
);

api.OfferTermsModel _termsModel() => api.OfferTermsModel(
  countUnit: api.CountUnit.VIEW,
  fixedCash: 0,
  format: api.ContentFormat.REELS,
  maxCashBurden: 0,
  perViewCap: null,
  pieces: 1,
  settlementMethod: api.SettlementMethod.NONE,
  usageRights: api.UsageRights.STORE_REPOST_3M,
  viewRatePerThousand: null,
  voucherName: '식사권',
  voucherPeople: 2,
  voucherValue: 40000,
);

api.OfferVersionModel _versionModel(int number, String? date) =>
    api.OfferVersionModel(
      authorParty: number == 1 ? api.OfferParty.STORE : api.OfferParty.CREATOR,
      createdAt: DateTime.utc(2026, 11, 20),
      deliveryDueDate: date,
      idea: null,
      number: number,
      series: null,
      terms: _termsModel(),
    );

api.ProposalDetailModel _detailModel({
  api.ProposalGroup group = api.ProposalGroup.WAITING,
  api.ProposalEndKind? endKind,
  api.OfferEndReason? endReason,
  bool seen = false,
  DateTime? seenAt,
}) => api.ProposalDetailModel(
  changed: const [],
  collaborationId: null,
  counterpart: api.ProposalPersonModel(
    name: '하루 한 컵',
    photoUrl: null,
    userId: 'u1',
  ),
  endKind: endKind,
  endReason: endReason,
  expiresAt: DateTime.utc(2026, 11, 27),
  feeRate: 10,
  group: group,
  latest: _versionModel(1, null),
  kind: api.OfferKind.STANDARD,
  myParty: api.OfferParty.STORE,
  needsInstagram: false,
  requiredConnection: null,
  offerId: 'o1',
  previous: null,
  seenAt: seenAt,
  seenByCounterpart: seen,
  status: api.OfferView.WAITING,
  store: api.ProposalStoreModel(id: 's1', name: '한그릇 라멘', recruitLine: null),
);

void main() {
  test('tells the server which version was seen', () async {
    final fake = FakeHttpClient()..statusCode = 204;

    await _repo(fake).markSeen('o1', 3);

    final request = fake.requests.single as http.Request;
    expect(request.method, 'POST');
    expect(request.url.path, '/offers/o1/seen');
    expect(jsonDecode(request.body), {'version': 3});
  });

  test('reads when the other side saw the latest version', () async {
    final at = DateTime.utc(2026, 11, 26, 5, 30);
    final fake = FakeHttpClient()
      ..body = jsonEncode(_detailModel(seen: true, seenAt: at).toJson());

    final detail = await _repo(fake).fetchDetail('o1');

    expect(detail.seenAt, at);
  });

  test('reads a block only as the blocker side of the end', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode(
        _detailModel(
          group: api.ProposalGroup.ENDED,
          endKind: api.ProposalEndKind.ENDED,
          endReason: api.OfferEndReason.BLOCKED,
        ).toJson(),
      );

    final detail = await _repo(fake).fetchDetail('o1');

    expect(detail.endedByMyBlock, isTrue);
    expect(detail.endReason, isNull);
  });

  test('sends the draft delivery date with the next version', () async {
    final fake = FakeHttpClient()..body = '{}';

    await _repo(fake)
        .reply('o1', _terms.withDeliveryDueDate(DateTime(2026, 12, 20)))
        .catchError((_) {});

    final request = fake.requests.single as http.Request;
    expect(request.url.path, '/offers/o1/versions');
    expect(jsonDecode(request.body)['deliveryDueDate'], '2026-12-20');
  });

  test(
    'sends an explicit null when the draft goes back to fourteen days',
    () async {
      final fake = FakeHttpClient()..body = '{}';

      await _repo(fake).reply('o1', _terms).catchError((_) {});

      final body =
          jsonDecode((fake.requests.single as http.Request).body)
              as Map<String, dynamic>;
      // 키를 빼면 서버가 앞 판본의 날짜를 이어 쓴다. 비운 날짜는 null로 명시한다.
      expect(body.containsKey('deliveryDueDate'), isTrue);
      expect(body['deliveryDueDate'], isNull);
    },
  );

  test(
    'reads the delivery date of each version and the changed marker',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode(
          api.ProposalDetailModel(
            changed: ['DELIVERY_DUE_DATE'],
            collaborationId: null,
            counterpart: api.ProposalPersonModel(
              name: '하루 한 컵',
              photoUrl: null,
              userId: 'u1',
            ),
            endKind: null,
            endReason: null,
            expiresAt: DateTime.utc(2026, 11, 27),
            feeRate: 10,
            group: api.ProposalGroup.MY_TURN,
            latest: _versionModel(2, '2026-12-20'),
            kind: api.OfferKind.STANDARD,
            myParty: api.OfferParty.STORE,
            needsInstagram: false,
            requiredConnection: null,
            offerId: 'o1',
            previous: _versionModel(1, null),
            seenAt: null,
            seenByCounterpart: false,
            status: api.OfferView.WAITING,
            store: api.ProposalStoreModel(
              id: 's1',
              name: '한그릇 라멘',
              recruitLine: null,
            ),
          ).toJson(),
        );

      final detail = await _repo(fake).fetchDetail('o1');

      expect(detail.latest.terms.deliveryDueDate, DateTime(2026, 12, 20));
      expect(detail.previous!.terms.deliveryDueDate, isNull);
      expect(detail.changed, {ProposalField.deliveryDueDate});
    },
  );
}

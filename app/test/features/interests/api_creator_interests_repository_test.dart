import 'dart:convert';

import 'package:cora/features/interests/data/api_creator_interests_repository.dart';
import 'package:cora/features/interests/domain/creator_interests_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiCreatorInterestsRepository _repo(FakeHttpClient fake) =>
    ApiCreatorInterestsRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

api.ProposalRowModel _rowModel(String offerId, api.OfferParty initiatedBy) =>
    api.ProposalRowModel(
      collaborationId: null,
      counter: false,
      counterpart: api.ProposalCounterpartModel(name: '한그릇 라멘', photoUrl: null),
      daysLeft: 3,
      endKind: null,
      endReason: null,
      format: api.ContentFormat.REELS,
      group: api.ProposalGroup.WAITING,
      initiatedBy: initiatedBy,
      kind: api.OfferKind.STANDARD,
      offerId: offerId,
      pieces: 1,
      seenAt: null,
      seenByCounterpart: false,
      version: 1,
    );

void main() {
  test('maps my applications to applied stores', () async {
    final appliedAt = DateTime.utc(2026, 11, 29, 9, 30);
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        api.MyApplicationModel(
          applicationId: 'a1',
          appliedAt: appliedAt,
          photoUrl: 'https://example.com/s1.jpg',
          status: api.ApplicationStatus.APPLIED,
          storeId: 's1',
          storeName: '한그릇 라멘',
        ).toJson(),
      ]);

    final stores = await _repo(fake).fetchAppliedStores();

    expect(fake.requests.single.url.path, '/applications/mine');
    expect(stores, hasLength(1));
    expect(stores.single.storeId, 's1');
    expect(stores.single.name, '한그릇 라멘');
    expect(stores.single.photoUrl, 'https://example.com/s1.jpg');
    expect(stores.single.appliedAt, appliedAt);
  });

  test('keeps only proposals the creator started', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        _rowModel('o-store', api.OfferParty.STORE).toJson(),
        _rowModel('o-creator', api.OfferParty.CREATOR).toJson(),
      ]);

    final rows = await _repo(fake).fetchSentProposals();

    final request = fake.requests.single;
    expect(request.url.path, '/offers/proposals');
    expect(request.url.queryParameters['tab'], 'active');
    expect(rows, hasLength(1));
    expect(rows.single.offerId, 'o-creator');
    expect(rows.single.name, '한그릇 라멘');
  });

  test('turns an API error into InterestsFailure', () async {
    final fake = FakeHttpClient()
      ..statusCode = 500
      ..body = '{"error":{"code":"INTERNAL","message":"x","details":null}}';

    await expectLater(
      _repo(fake).fetchAppliedStores(),
      throwsA(isA<InterestsFailure>()),
    );
    await expectLater(
      _repo(fake).fetchSentProposals(),
      throwsA(isA<InterestsFailure>()),
    );
  });
}

import 'dart:convert';

import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/store_home/data/api_store_home_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiStoreHomeRepository _repo(FakeHttpClient fake) => ApiStoreHomeRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

const _terms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(voucher: Voucher(name: '식사권', value: 40000, people: 2)),
);

Map<String, dynamic> _body(FakeHttpClient fake) =>
    jsonDecode((fake.requests.single as http.Request).body)
        as Map<String, dynamic>;

void main() {
  test('sends the chosen delivery date with a new offer', () async {
    final fake = FakeHttpClient()..body = '{}';

    await _repo(fake)
        .sendOffer('c1', _terms.withDeliveryDueDate(DateTime(2026, 12, 5)))
        .catchError((_) {});

    expect(fake.requests.single.url.path, '/offers');
    expect(_body(fake)['deliveryDueDate'], '2026-12-05');
  });

  test(
    'sends an explicit null date when the offer keeps fourteen days',
    () async {
      final fake = FakeHttpClient()..body = '{}';

      await _repo(fake).sendOffer('c1', _terms).catchError((_) {});

      expect(_body(fake).containsKey('deliveryDueDate'), isTrue);
      expect(_body(fake)['deliveryDueDate'], isNull);
    },
  );
}

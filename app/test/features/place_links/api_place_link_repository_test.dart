import 'dart:convert';

import 'package:cora/features/place_links/data/api_place_link_repository.dart';
import 'package:cora/features/place_links/domain/place_link_card.dart';
import 'package:cora/features/place_links/domain/place_link_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

Map<String, Object?> _card({String status = 'PENDING', String? address}) => {
  'id': 'link-1',
  'status': status,
  'refName': '하루카페',
  'refAddress': address,
  'postUrl': 'https://blog.naver.com/coratest/place-confirm1',
  'storeName': '한그릇 라멘',
};

ApiPlaceLinkRepository _repo(FakeHttpClient fake) => ApiPlaceLinkRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

void main() {
  test('reads the pending cards from the server', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'items': [_card(address: '서울 성동구 아차산로 33'), _card()],
      });

    final cards = await _repo(fake).pending();

    expect(fake.requests.single.method, 'GET');
    expect(fake.requests.single.url.path, '/stores/me/place-links/pending');
    expect(cards, hasLength(2));
    expect(cards.first.status, PlaceLinkStatus.pending);
    expect(cards.first.refName, '하루카페');
    expect(cards.first.refAddress, '서울 성동구 아차산로 33');
    expect(cards.first.storeName, '한그릇 라멘');
    expect(cards.last.refAddress, isNull);
  });

  test('confirm and reject post to the card and map the new status', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_card(status: 'LINKED'));
    final confirmed = await _repo(fake).confirm('link-1');
    expect(fake.requests.single.method, 'POST');
    expect(
      fake.requests.single.url.path,
      '/stores/me/place-links/link-1/confirm',
    );
    expect(confirmed.status, PlaceLinkStatus.linked);

    final other = FakeHttpClient()
      ..body = jsonEncode(_card(status: 'REJECTED'));
    final rejected = await _repo(other).reject('link-1');
    expect(
      other.requests.single.url.path,
      '/stores/me/place-links/link-1/reject',
    );
    expect(rejected.status, PlaceLinkStatus.rejected);
  });

  test('a 409 keeps the message the server sent', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body =
          '{"error":{"code":"CONFLICT","message":"다른 가게에 이미 연결된 곳이에요.","details":null}}';

    await expectLater(
      _repo(fake).confirm('link-1'),
      throwsA(
        isA<PlaceLinkFailure>()
            .having((e) => e.isConflict, 'conflict', true)
            .having((e) => e.message, 'message', '다른 가게에 이미 연결된 곳이에요.'),
      ),
    );
  });

  test('a 5xx drops the server message', () async {
    final fake = FakeHttpClient()
      ..statusCode = 500
      ..body = '{"error":{"code":"INTERNAL","message":"내부 사정","details":null}}';

    await expectLater(
      _repo(fake).pending(),
      throwsA(
        isA<PlaceLinkFailure>().having((e) => e.message, 'message', null),
      ),
    );
  });
}

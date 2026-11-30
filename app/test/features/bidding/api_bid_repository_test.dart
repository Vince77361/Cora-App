import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cora/features/bidding/data/api_bid_repository.dart';
import 'package:cora/features/bidding/domain/bid_candidate.dart';
import 'package:cora/features/bidding/domain/bid_repository.dart';
import 'package:cora/features/offers/domain/offer_view.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart'
    show IndustryCategory;
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiBidRepository _repo(FakeHttpClient fake) => ApiBidRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

Map<String, dynamic> _sent(http.BaseRequest request) =>
    jsonDecode((request as http.Request).body) as Map<String, dynamic>;

String _conflict(String message, Map<String, Object?> details) => jsonEncode({
  'error': {'code': 'CONFLICT', 'message': message, 'details': details},
});

void main() {
  test('reads the weekly budget and sets a new one', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'weekStart': '2026-11-30',
        'amount': 500000,
        'used': 180000,
        'remaining': 320000,
        'sentCount': 2,
      });
    final repo = _repo(fake);

    final budget = await repo.fetchBudget();
    expect(fake.requests.single.url.path, '/bids/budget');
    expect(budget.amount, 500000);
    expect(budget.remaining, 320000);
    expect(budget.sentCount, 2);

    await repo.setBudget(300000);
    expect(fake.requests.last.method, 'PUT');
    expect(_sent(fake.requests.last), {'amount': 300000});
  });

  test('maps candidates with field, kind and expected views', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        {
          'creatorId': 'c1',
          'displayName': '하루 한 컵',
          'coverUrl': 'https://x/c1.jpg',
          'coverKind': 'VIDEO',
          'field': 'LIVING',
          'contentFocus': null,
          'followers': 640,
          'expectedViews': {'min': 256, 'max': 384, 'estimated': true},
          'otherSido': '부산',
        },
        {
          'creatorId': 'c2',
          'displayName': '민의 옷장 기록',
          'coverUrl': 'https://x/c2.jpg',
          'coverKind': 'PHOTO',
          'field': null,
          'contentFocus': '코디',
          'followers': null,
          'expectedViews': null,
          'otherSido': null,
        },
      ]);

    final cards = await _repo(fake).fetchCandidates(first: 'c9');

    expect(fake.requests.single.url.path, '/bids/candidates');
    expect(fake.requests.single.url.queryParameters['first'], 'c9');
    expect(cards.first.field, IndustryCategory.living);
    expect(cards.first.coverKind, BidCoverKind.video);
    expect(cards.first.expectedViews!.estimated, isTrue);
    expect(cards.first.otherSido, '부산');
    expect(cards.last.coverKind, BidCoverKind.photo);
    expect(cards.last.expectedViews, isNull);
  });

  test('places a bid and passes a candidate', () async {
    final fake = FakeHttpClient()
      ..respond = ((r) => r.url.path == '/bids/passes' ? 204 : 201)
      // 앱은 보낸 오퍼의 본문을 쓰지 않는다.
      ..body = '';
    final repo = _repo(fake);

    await repo.pass('c1');
    expect(fake.requests.last.url.path, '/bids/passes');
    expect(_sent(fake.requests.last), {'creatorId': 'c1'});

    await repo.place('c2', 50000);
    expect(fake.requests.last.url.path, '/bids');
    expect(_sent(fake.requests.last), {'creatorId': 'c2', 'amount': 50000});
  });

  test('turns budget conflicts into their own exceptions', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = _conflict('이번 주 남은 예산을 넘어요.', {
        'reason': 'BUDGET_EXCEEDED',
        'remaining': 20000,
      });
    final repo = _repo(fake);

    await expectLater(
      repo.place('c1', 50000),
      throwsA(
        isA<BudgetExceededException>().having(
          (e) => e.remaining,
          'remaining',
          20000,
        ),
      ),
    );

    fake.body = _conflict('예산을 먼저 정해 주세요.', {'reason': 'BUDGET_MISSING'});
    await expectLater(
      repo.place('c1', 50000),
      throwsA(isA<BudgetMissingException>()),
    );

    // 다른 409는 서버 문구를 그대로 싣는다.
    fake.body = _conflict('이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.', {});
    await expectLater(
      repo.setBudget(30000),
      throwsA(
        isA<BidFailure>().having(
          (e) => e.message,
          'message',
          '이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.',
        ),
      ),
    );

    fake.statusCode = 500;
    fake.body = '';
    await expectLater(
      repo.fetchBudget(),
      throwsA(isA<BidFailure>().having((e) => e.message, 'message', isNull)),
    );
  });

  test(
    'turns a server error or a network failure into a plain failure',
    () async {
      // 서버 500(공통 오류 형식의 INTERNAL)은 문구를 싣지 않는 실패다. 화면이 기본 문구를 쓴다.
      final fake = FakeHttpClient()
        ..statusCode = 500
        ..body = jsonEncode({
          'error': {'code': 'INTERNAL', 'message': '서버 오류', 'details': null},
        });
      await expectLater(
        _repo(fake).place('c1', 50000),
        throwsA(isA<BidFailure>().having((e) => e.message, 'message', isNull)),
      );

      // 응답을 받지 못한 연결 실패와 시간 초과도 같다.
      for (final error in <Object>[
        const SocketException('끊김'),
        TimeoutException('늦음'),
      ]) {
        final broken = _ThrowingClient(error);
        final repo = ApiBidRepository(
          api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = broken,
        );
        await expectLater(
          repo.place('c1', 50000),
          throwsA(
            isA<BidFailure>().having((e) => e.message, 'message', isNull),
          ),
        );
      }
    },
  );

  test(
    'maps this week results with creator, view, payment and dates',
    () async {
      Map<String, Object?> creator(String id, String name) => {
        'userId': id,
        'displayName': name,
        'photoUrl': 'https://x/$id.jpg',
        'instagramConnected': true,
        'nationwide': false,
        'contentFocus': null,
        'followers': 2100,
        'regionSido': null,
        'regionSigungu': null,
      };
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'weekStart': '2026-11-30',
          'budget': 500000,
          'used': 180000,
          'counts': {'accepted': 1, 'waiting': 1, 'declined': 1},
          'bids': [
            {
              'offerId': 'o1',
              'creator': creator('c1', '서윤의 작은 취향'),
              'amount': 100000,
              'view': 'ACCEPTED',
              'paid': true,
              'collaborationId': 'k1',
              'respondDueAt': '2026-12-02T03:00:00.000Z',
              'sentAt': '2026-11-30T03:00:00.000Z',
            },
            {
              'offerId': 'o3',
              'creator': creator('c3', '하루 한 컵'),
              'amount': 30000,
              'view': 'EXPIRED',
              'paid': false,
              'collaborationId': null,
              'respondDueAt': '2026-12-01T03:00:00.000Z',
              'sentAt': '2026-11-29T03:00:00.000Z',
            },
          ],
        });

      final results = await _repo(fake).fetchResults();

      expect(fake.requests.single.url.path, '/bids/results');
      expect(results.budget, 500000);
      expect(results.used, 180000);
      expect(results.counts.accepted, 1);
      expect(results.counts.declined, 1);
      final paid = results.bids.first;
      expect(paid.creatorId, 'c1');
      expect(paid.creatorName, '서윤의 작은 취향');
      expect(paid.creatorPhotoUrl, 'https://x/c1.jpg');
      expect(paid.view, OfferView.accepted);
      expect(paid.paid, isTrue);
      expect(paid.collaborationId, 'k1');
      expect(paid.respondDueAt, DateTime.utc(2026, 12, 2, 3));
      final expired = results.bids.last;
      expect(expired.view, OfferView.expired);
      expect(expired.collaborationId, isNull);
    },
  );
}

/// 요청마다 [error]를 던지는 HTTP 클라이언트(연결 실패·시간 초과 흉내).
class _ThrowingClient extends http.BaseClient {
  _ThrowingClient(this.error);

  final Object error;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) =>
      Future.error(error);
}

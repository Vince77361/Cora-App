import 'dart:convert';

import 'package:cora/features/offers/data/api_received_offers_repository.dart';
import 'package:cora/features/offers/domain/received_offers_repository.dart';
import 'package:cora/features/proposals/domain/proposal.dart' show EndReason;
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiReceivedOffersRepository _repo(FakeHttpClient fake) =>
    ApiReceivedOffersRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

String _error(String code, String details) =>
    '{"error":{"code":"$code","message":"x","details":$details}}';

void main() {
  test('tells the server which version the card showed', () async {
    final fake = FakeHttpClient()..statusCode = 204;

    await _repo(fake).markSeen('o1', 2);

    final request = fake.requests.single as http.Request;
    expect(request.method, 'POST');
    expect(request.url.path, '/offers/o1/seen');
    expect(jsonDecode(request.body), {'version': 2});
  });

  test('sends the reason to the server', () async {
    const wire = {
      EndReason.schedule: 'SCHEDULE',
      EndReason.terms: 'TERMS',
      EndReason.otherPartner: 'OTHER_PARTNER',
      EndReason.noReason: 'NO_REASON',
    };
    for (final MapEntry(key: reason, value: code) in wire.entries) {
      final fake = FakeHttpClient()..statusCode = 204;

      // 응답 본문은 이 테스트가 보는 것이 아니라서 읽지 못해도 요청만 확인한다.
      await _repo(fake).decline('o1', reason).catchError((_) {});

      final request = fake.requests.single as http.Request;
      expect(request.method, 'POST');
      expect(request.url.path, '/offers/o1/decline');
      expect(jsonDecode(request.body), {'reason': code});
    }
  });

  test('sends the version number when accepting', () async {
    final fake = FakeHttpClient()..body = '{}';

    // 응답 본문은 이 테스트가 보는 것이 아니라서 읽지 못해도 요청만 확인한다.
    await _repo(fake).accept('o1', 3).catchError((_) {});

    final request = fake.requests.single;
    expect(request.method, 'POST');
    expect(request.url.path, '/offers/o1/accept');
    expect((request as http.Request).body, contains('"version":3'));
  });

  test('carries the latest version of a stale accept', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = _error('STALE_VERSION', '{"latestVersion":4}');

    await expectLater(
      _repo(fake).accept('o1', 2),
      throwsA(
        isA<ReceivedOffersFailure>()
            .having((f) => f.staleVersion, 'staleVersion', 4)
            .having((f) => f.conflict, 'conflict', isFalse),
      ),
    );
  });

  test(
    'treats a stale accept without a number like an already handled offer',
    () async {
      final fake = FakeHttpClient()
        ..statusCode = 409
        ..body = _error('STALE_VERSION', 'null');

      await expectLater(
        _repo(fake).accept('o1', 2),
        throwsA(
          isA<ReceivedOffersFailure>()
              .having((f) => f.staleVersion, 'staleVersion', isNull)
              .having((f) => f.conflict, 'conflict', isTrue),
        ),
      );
    },
  );

  test('reads the agreed delivery date of a received offer', () async {
    api.OfferTermsModel terms() => api.OfferTermsModel(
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
    api.ReceivedOfferModel offer(String? date) => api.ReceivedOfferModel(
      bestShootingTime: null,
      canUndoDecline: false,
      collaborationId: null,
      deliveryDueDate: date,
      id: 'o1',
      kind: api.OfferKind.STANDARD,
      myTurn: true,
      needsInstagram: false,
      requiredConnection: null,
      receivedAt: DateTime.utc(2026, 11, 20),
      respondDueAt: DateTime.utc(2026, 11, 27),
      store: api.StoreSummaryModel(
        category: null,
        coverPhotoUrl: null,
        defaultTerms: terms(),
        id: 's1',
        industry: api.IndustryCategory.FOOD_CAFE,
        name: '한그릇 라멘',
        neighborhood: '성수동',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
      ),
      storeIntro: null,
      terms: terms(),
      version: 1,
      view: api.OfferView.WAITING,
    );
    final fake = FakeHttpClient()
      ..body = jsonEncode([offer('2026-12-20').toJson(), offer(null).toJson()]);

    final rows = await _repo(fake).fetchNew();

    expect(rows[0].terms.deliveryDueDate, DateTime(2026, 12, 20));
    expect(rows[1].terms.deliveryDueDate, isNull);
  });

  test('keeps the server message of a refused accept', () async {
    const message = '납품일이 너무 가까워 수락할 수 없어요. 날짜를 바꿔 다시 제안해 주세요.';
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body =
          '{"error":{"code":"CONFLICT","message":"$message","details":null}}';

    await expectLater(
      _repo(fake).accept('o1', 1),
      throwsA(
        isA<ReceivedOffersFailure>()
            .having((f) => f.conflict, 'conflict', isTrue)
            .having((f) => f.message, 'message', message),
      ),
    );
  });
}

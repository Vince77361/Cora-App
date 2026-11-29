import 'dart:convert';

import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/retrospective/data/api_retrospective_repository.dart';
import 'package:cora/features/retrospective/domain/retro_chip.dart';
import 'package:cora/features/retrospective/domain/retrospective.dart';
import 'package:cora/features/retrospective/domain/retrospective_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiRetrospectiveRepository _repo(FakeHttpClient fake) =>
    ApiRetrospectiveRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

Map<String, Object?> _json({
  List<String> good = const ['FREEDOM', 'ACCURATE_INFO'],
  List<String> change = const ['DELIVERY'],
  String? nextAvailableFrom = '2026-12-01',
  int? nextHopeFee = 400000,
  bool wantAgain = true,
  Map<String, Object?>? newProposal,
}) => {
  'collaborationId': 'col-1',
  'counterpartName': '한그릇 라멘',
  'goodPoints': good,
  'changePoints': change,
  'nextAvailableFrom': nextAvailableFrom,
  'nextHopeFee': nextHopeFee,
  'wantAgain': wantAgain,
  'updatedAt': '2026-11-25T03:00:00.000Z',
  'newProposal': newProposal,
};

String _error(String code, String message) => jsonEncode({
  'error': {'code': code, 'message': message, 'details': null},
});

void main() {
  test('fetchMine maps the wire fields to the domain model', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_json());

    final r = await _repo(fake).fetchMine('col-1');

    expect(fake.requests.single.method, 'GET');
    expect(
      fake.requests.single.url.path,
      '/collaborations/col-1/retrospective',
    );
    expect(r, isNotNull);
    expect(r!.collaborationId, 'col-1');
    expect(r.counterpartName, '한그릇 라멘');
    expect(r.goodPoints, [RetroChip.freedom, RetroChip.accurateInfo]);
    expect(r.changePoints, [RetroChip.delivery]);
    expect(r.wantAgain, isTrue);
    expect(r.nextHopeFee, 400000);
    expect(r.updatedAt, DateTime.utc(2026, 11, 25, 3));
    expect(r.newProposal, isNull);
  });

  test('a date-only value becomes a date without a time', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_json());

    final r = await _repo(fake).fetchMine('col-1');

    expect(r!.nextAvailableFrom, DateTime(2026, 12, 1));
    expect(r.nextAvailableFrom!.isUtc, isFalse);
  });

  test('missing optional values stay null', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode(_json(nextAvailableFrom: null, nextHopeFee: null));

    final r = await _repo(fake).fetchMine('col-1');

    expect(r!.nextAvailableFrom, isNull);
    expect(r.nextHopeFee, isNull);
  });

  test('every chip name maps both ways', () async {
    const wire = {
      RetroChip.freedom: 'FREEDOM',
      RetroChip.fastFeedback: 'FAST_FEEDBACK',
      RetroChip.accurateInfo: 'ACCURATE_INFO',
      RetroChip.paymentPromise: 'PAYMENT_PROMISE',
      RetroChip.delivery: 'DELIVERY',
      RetroChip.trialPeriod: 'TRIAL_PERIOD',
      RetroChip.revisionCount: 'REVISION_COUNT',
      RetroChip.creatorResponseSpeed: 'CREATOR_RESPONSE_SPEED',
      RetroChip.quality: 'QUALITY',
      RetroChip.onSchedule: 'ON_SCHEDULE',
      RetroChip.communication: 'COMMUNICATION',
      RetroChip.understanding: 'UNDERSTANDING',
      RetroChip.schedule: 'SCHEDULE',
      RetroChip.revisionProcess: 'REVISION_PROCESS',
      RetroChip.commissionerResponseSpeed: 'COMMISSIONER_RESPONSE_SPEED',
      RetroChip.terms: 'TERMS',
    };
    expect(wire.length, RetroChip.values.length);

    final read = FakeHttpClient()
      ..body = jsonEncode(_json(good: wire.values.toList(), change: []));
    final r = await _repo(read).fetchMine('col-1');
    expect(r!.goodPoints, wire.keys.toList());

    final write = FakeHttpClient()..body = jsonEncode(_json());
    await _repo(write).save(
      'col-1',
      RetrospectiveInput(
        goodPoints: wire.keys.toList(),
        changePoints: const [],
        wantAgain: true,
      ),
    );
    final sent =
        jsonDecode((write.requests.single as dynamic).body as String) as Map;
    expect(sent['goodPoints'], wire.values.toList());
  });

  test('a 404 means no retrospective yet and returns null', () async {
    final fake = FakeHttpClient()
      ..statusCode = 404
      ..body = _error('NOT_FOUND', '회고가 없어요.');

    expect(await _repo(fake).fetchMine('col-1'), isNull);
  });

  test('other read failures are thrown with the server text on 4xx', () async {
    final forbidden = FakeHttpClient()
      ..statusCode = 403
      ..body = _error('FORBIDDEN', '볼 수 없어요.');
    await expectLater(
      _repo(forbidden).fetchMine('col-1'),
      throwsA(
        isA<RetrospectiveFailure>().having(
          (e) => e.message,
          'message',
          '볼 수 없어요.',
        ),
      ),
    );

    final broken = FakeHttpClient()
      ..statusCode = 500
      ..body = _error('INTERNAL', 'db password leaked');
    await expectLater(
      _repo(broken).fetchMine('col-1'),
      throwsA(
        isA<RetrospectiveFailure>().having((e) => e.message, 'message', isNull),
      ),
    );
  });

  test('save puts the input as a whole and maps the answer', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode(
        _json(
          newProposal: {
            'screen': 'F1',
            'recipientKind': 'CREATOR',
            'recipientId': 'cr-1',
            'campaignId': 'camp-1',
          },
        ),
      );

    final r = await _repo(fake).save(
      'col-1',
      RetrospectiveInput(
        goodPoints: const [RetroChip.freedom],
        changePoints: const [RetroChip.delivery],
        nextAvailableFrom: DateTime(2026, 12, 1),
        nextHopeFee: 400000,
        wantAgain: true,
      ),
    );

    final req = fake.requests.single;
    expect(req.method, 'PUT');
    expect(req.url.path, '/collaborations/col-1/retrospective');
    expect(jsonDecode((req as dynamic).body as String), {
      'goodPoints': ['FREEDOM'],
      'changePoints': ['DELIVERY'],
      'nextAvailableFrom': '2026-12-01',
      'nextHopeFee': 400000,
      'wantAgain': true,
    });
    expect(r.newProposal, isNotNull);
    expect(r.newProposal!.screen, NewProposalScreen.f1);
    expect(r.newProposal!.recipientKind, CounterpartKind.creator);
    expect(r.newProposal!.recipientId, 'cr-1');
  });

  test('save sends null values to clear them', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_json());

    await _repo(fake).save(
      'col-1',
      const RetrospectiveInput(
        goodPoints: [],
        changePoints: [],
        wantAgain: false,
      ),
    );

    final sent =
        jsonDecode((fake.requests.single as dynamic).body as String) as Map;
    expect(sent['nextAvailableFrom'], isNull);
    expect(sent['nextHopeFee'], isNull);
    expect(sent['wantAgain'], false);
  });

  test('new proposal targets of each screen and recipient kind map', () async {
    const cases = [
      ('F1', 'CREATOR', NewProposalScreen.f1, CounterpartKind.creator),
      ('F6', 'STORE', NewProposalScreen.f6, CounterpartKind.store),
    ];
    for (final (screen, kind, wantScreen, wantKind) in cases) {
      final fake = FakeHttpClient()
        ..body = jsonEncode(
          _json(
            newProposal: {
              'screen': screen,
              'recipientKind': kind,
              'recipientId': 'x-1',
              'campaignId': null,
            },
          ),
        );
      final r = await _repo(fake).fetchMine('col-1');
      expect(r!.newProposal!.screen, wantScreen, reason: '$screen/$kind');
      expect(r.newProposal!.recipientKind, wantKind, reason: '$screen/$kind');
    }
  });

  test(
    'a retrospective whose recipient is a brand has no next proposal',
    () async {
      // 서버는 통합 2 전까지 크리에이터의 브랜드 상대 회고에 받는 사람 BRAND(F1·KEEP)를 내려 준다.
      for (final screen in ['F1', 'KEEP']) {
        final fake = FakeHttpClient()
          ..body = jsonEncode(
            _json(
              newProposal: {
                'screen': screen,
                'recipientKind': 'BRAND',
                'recipientId': 'brand-1',
                'campaignId': 'camp-1',
              },
            ),
          );
        final r = await _repo(fake).fetchMine('col-1');
        expect(r!.newProposal, isNull, reason: screen);
      }
    },
  );

  test('save maps 409 to a conflict with the server text', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = _error('CONFLICT', '정산이 끝난 뒤에 회고를 남길 수 있어요.');

    await expectLater(
      _repo(fake).save(
        'col-1',
        const RetrospectiveInput(
          goodPoints: [],
          changePoints: [],
          wantAgain: true,
        ),
      ),
      throwsA(
        isA<RetrospectiveFailure>()
            .having((e) => e.conflict, 'conflict', isTrue)
            .having((e) => e.message, 'message', '정산이 끝난 뒤에 회고를 남길 수 있어요.'),
      ),
    );
  });

  test('save maps 400 and 404 with the server text', () async {
    final bad = FakeHttpClient()
      ..statusCode = 400
      ..body = _error(
        'VALIDATION_FAILED',
        '희망 제작비는 1만 원 단위로 1만 원에서 1,000만 원까지 입력해 주세요.',
      );
    await expectLater(
      _repo(bad).save(
        'col-1',
        const RetrospectiveInput(
          goodPoints: [],
          changePoints: [],
          wantAgain: true,
        ),
      ),
      throwsA(
        isA<RetrospectiveFailure>().having(
          (e) => e.message,
          'message',
          contains('1만 원 단위'),
        ),
      ),
    );

    final missing = FakeHttpClient()
      ..statusCode = 404
      ..body = _error('NOT_FOUND', '협업을 찾을 수 없어요.');
    await expectLater(
      _repo(missing).save(
        'col-1',
        const RetrospectiveInput(
          goodPoints: [],
          changePoints: [],
          wantAgain: true,
        ),
      ),
      throwsA(
        isA<RetrospectiveFailure>().having(
          (e) => e.notFound,
          'notFound',
          isTrue,
        ),
      ),
    );
  });

  test('a network failure becomes a plain failure without text', () async {
    final fake = FakeHttpClient()..statusCode = 502;

    await expectLater(
      _repo(fake).save(
        'col-1',
        const RetrospectiveInput(
          goodPoints: [],
          changePoints: [],
          wantAgain: true,
        ),
      ),
      throwsA(
        isA<RetrospectiveFailure>()
            .having((e) => e.message, 'message', isNull)
            .having((e) => e.conflict, 'conflict', isFalse),
      ),
    );
  });
}

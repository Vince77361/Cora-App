import 'dart:convert';

import 'package:cora/features/keep/data/api_keep_repository.dart';
import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiKeepRepository _repo(FakeHttpClient fake) => ApiKeepRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

Map<String, Object?> _row({
  String id = 'k-1',
  String kind = 'COMPLETED',
  String? dropReason,
  String counterpartKind = 'STORE',
  String? photoUrl = 'https://example.test/s.jpg',
  bool? wantAgain = true,
  String? availableFrom = '2026-12-01',
  int? hopeFee = 400000,
  Map<String, Object?>? nextAction,
  bool canMakeGreeting = true,
  bool hasContract = true,
  bool hasRetrospective = true,
}) => {
  'id': id,
  'collaborationId': 'col-1',
  'conversationId': 'conv-1',
  'kind': kind,
  'dropReason': dropReason,
  'hasRetrospective': hasRetrospective,
  'wantAgain': wantAgain,
  'counterpart': {
    'userId': 'u-9',
    'kind': counterpartKind,
    'name': '한그릇 라멘',
    'photoUrl': photoUrl,
  },
  'contextLabel': '리뷰 릴스',
  'availableFrom': availableFrom,
  'hopeFee': hopeFee,
  'endedAt': '2026-11-20T03:00:00.000Z',
  'hasContract': hasContract,
  'canMakeGreeting': canMakeGreeting,
  'nextAction': nextAction,
};

String _error(String code, String message) => jsonEncode({
  'error': {'code': code, 'message': message, 'details': null},
});

void main() {
  test('fetch maps every field of a completed row', () async {
    final fake = FakeHttpClient()..body = jsonEncode([_row()]);

    final rows = await _repo(fake).fetch(KeepTab.all);

    expect(fake.requests.single.method, 'GET');
    expect(fake.requests.single.url.path, '/keep-entries');
    expect(fake.requests.single.url.queryParameters['tab'], 'all');
    final e = rows.single;
    expect(e.id, 'k-1');
    expect(e.collaborationId, 'col-1');
    expect(e.conversationId, 'conv-1');
    expect(e.kind, KeepKind.completed);
    expect(e.dropReason, isNull);
    expect(e.hasRetrospective, isTrue);
    expect(e.wantAgain, isTrue);
    expect(e.counterpart.userId, 'u-9');
    expect(e.counterpart.kind, CounterpartKind.store);
    expect(e.counterpart.name, '한그릇 라멘');
    expect(e.counterpart.photoUrl, 'https://example.test/s.jpg');
    expect(e.contextLabel, '리뷰 릴스');
    expect(e.availableFrom, DateTime(2026, 12, 1));
    expect(e.hopeFee, 400000);
    expect(e.endedAt, DateTime.utc(2026, 11, 20, 3));
    expect(e.hasContract, isTrue);
    expect(e.canMakeGreeting, isTrue);
    expect(e.nextAction, isNull);
  });

  test('each tab is sent as its query value', () async {
    for (final (tab, wire) in [
      (KeepTab.all, 'all'),
      (KeepTab.completed, 'completed'),
      (KeepTab.dropped, 'dropped'),
    ]) {
      final fake = FakeHttpClient()..body = '[]';
      await _repo(fake).fetch(tab);
      expect(fake.requests.single.url.queryParameters['tab'], wire);
    }
  });

  test('an empty answer is an empty list', () async {
    final fake = FakeHttpClient()..body = '[]';
    expect(await _repo(fake).fetch(KeepTab.all), isEmpty);
  });

  test('dropped rows keep their reason and null values stay null', () async {
    const reasons = {
      'SCHEDULE': KeepDropReason.schedule,
      'BUDGET': KeepDropReason.budget,
      'DIRECTION': KeepDropReason.direction,
      'OTHER': KeepDropReason.other,
      'ENDED_BY_OTHER': KeepDropReason.endedByOther,
      'CANCELLED_IN_PROGRESS': KeepDropReason.cancelledInProgress,
      'MISSED_DEADLINE': KeepDropReason.missedDeadline,
      'HALTED_REFUND': KeepDropReason.haltedRefund,
    };
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        for (final r in reasons.keys)
          _row(
            id: r,
            kind: 'DROPPED',
            dropReason: r,
            wantAgain: null,
            availableFrom: null,
            hopeFee: null,
            photoUrl: null,
            hasContract: false,
            hasRetrospective: false,
            canMakeGreeting: false,
          ),
      ]);

    final rows = await _repo(fake).fetch(KeepTab.dropped);

    expect([for (final e in rows) e.dropReason], reasons.values.toList());
    final e = rows.first;
    expect(e.kind, KeepKind.dropped);
    expect(e.wantAgain, isNull);
    expect(e.availableFrom, isNull);
    expect(e.hopeFee, isNull);
    expect(e.counterpart.photoUrl, isNull);
    expect(e.canMakeGreeting, isFalse);
    expect(e.hasContract, isFalse);
  });

  test('counterpart kinds and next actions map', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        _row(
          id: 'a',
          counterpartKind: 'CREATOR',
          nextAction: {'kind': 'SEND_OFFER', 'targetId': 'cr-1'},
        ),
        _row(
          id: 'c',
          counterpartKind: 'STORE',
          nextAction: {'kind': 'APPLY_STORE', 'targetId': 'st-1'},
        ),
      ]);

    final rows = await _repo(fake).fetch(KeepTab.all);

    expect(
      [for (final e in rows) e.counterpart.kind],
      [CounterpartKind.creator, CounterpartKind.store],
    );
    expect(
      [for (final e in rows) e.nextAction],
      [
        const NextAction(kind: NextActionKind.sendOffer, targetId: 'cr-1'),
        const NextAction(kind: NextActionKind.applyStore, targetId: 'st-1'),
      ],
    );
  });

  test('skips keep entries whose counterpart is a brand', () async {
    // 서버는 통합 2 전까지 브랜드 상대 줄과 캠페인 관심 걸음을 내려 준다. 앱은 읽을 때 버린다.
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        _row(
          id: 'brand',
          counterpartKind: 'BRAND',
          nextAction: {'kind': 'LIKE_CAMPAIGN', 'targetId': 'camp-1'},
        ),
        _row(id: 'store', counterpartKind: 'STORE'),
      ]);

    final rows = await _repo(fake).fetch(KeepTab.all);

    expect([for (final e in rows) e.id], ['store']);
  });

  test('a brand-only next step reads as no next step', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        _row(
          id: 'a',
          counterpartKind: 'CREATOR',
          nextAction: {'kind': 'LIKE_CREATOR', 'targetId': 'cr-2'},
        ),
        _row(
          id: 'b',
          counterpartKind: 'STORE',
          nextAction: {'kind': 'LIKE_CAMPAIGN', 'targetId': 'camp-1'},
        ),
      ]);

    final rows = await _repo(fake).fetch(KeepTab.all);

    expect([for (final e in rows) e.nextAction], [null, null]);
  });

  test('fetch failures carry the server text only on 4xx', () async {
    final forbidden = FakeHttpClient()
      ..statusCode = 403
      ..body = _error('FORBIDDEN', '볼 수 없어요.');
    await expectLater(
      _repo(forbidden).fetch(KeepTab.all),
      throwsA(
        isA<KeepFailure>().having((e) => e.message, 'message', '볼 수 없어요.'),
      ),
    );

    final broken = FakeHttpClient()
      ..statusCode = 500
      ..body = _error('INTERNAL', 'db password leaked');
    await expectLater(
      _repo(broken).fetch(KeepTab.all),
      throwsA(isA<KeepFailure>().having((e) => e.message, 'message', isNull)),
    );
  });

  group('update', () {
    test('sends both values and maps the answer', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode(_row(availableFrom: '2026-12-10', hopeFee: 300000));

      final e = await _repo(
        fake,
      ).update('k-1', availableFrom: DateTime(2026, 12, 10), hopeFee: 300000);

      final req = fake.requests.single as dynamic;
      expect(req.method, 'PATCH');
      expect(req.url.path, '/keep-entries/k-1');
      expect(jsonDecode(req.body as String), {
        'availableFrom': '2026-12-10',
        'hopeFee': 300000,
      });
      expect(e.availableFrom, DateTime(2026, 12, 10));
      expect(e.hopeFee, 300000);
    });

    test('leaves a value out of the body when it is not given', () async {
      final fake = FakeHttpClient()..body = jsonEncode(_row());

      await _repo(fake).update('k-1', hopeFee: 300000);

      final sent = jsonDecode((fake.requests.single as dynamic).body as String);
      expect(sent, {'hopeFee': 300000});
    });

    test('sends null only for a value that is cleared', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode(_row(availableFrom: null, hopeFee: 400000));

      await _repo(fake).update('k-1', clearAvailableFrom: true);

      final sent = jsonDecode((fake.requests.single as dynamic).body as String);
      expect(sent, {'availableFrom': null});
    });

    test('maps 400, 404 and 409 with the server text', () async {
      for (final (status, code, text) in [
        (400, 'VALIDATION_FAILED', '다음에 가능한 날은 오늘 이후여야 해요.'),
        (404, 'NOT_FOUND', '찾을 수 없어요.'),
        (409, 'CONFLICT', '지금은 고칠 수 없어요.'),
      ]) {
        final fake = FakeHttpClient()
          ..statusCode = status
          ..body = _error(code, text);
        await expectLater(
          _repo(fake).update('k-1', hopeFee: 300000),
          throwsA(
            isA<KeepFailure>()
                .having((e) => e.message, 'message', text)
                .having((e) => e.notFound, 'notFound', status == 404)
                .having((e) => e.conflict, 'conflict', status == 409),
          ),
        );
      }
    });
  });

  group('greeting', () {
    test('posts and returns the text for the conversation', () async {
      final fake = FakeHttpClient()
        ..statusCode = 201
        ..body = jsonEncode({
          'conversationId': 'conv-1',
          'text': '안녕하세요, 지난번 협업 즐거웠어요.',
        });

      final g = await _repo(fake).makeGreeting('k-1');

      final req = fake.requests.single;
      expect(req.method, 'POST');
      expect(req.url.path, '/keep-entries/k-1/greeting');
      expect(g.conversationId, 'conv-1');
      expect(g.text, '안녕하세요, 지난번 협업 즐거웠어요.');
    });

    test('429 is the daily limit', () async {
      final fake = FakeHttpClient()
        ..statusCode = 429
        ..body = _error('RATE_LIMITED', '오늘은 더 만들 수 없어요.');

      await expectLater(
        _repo(fake).makeGreeting('k-1'),
        throwsA(
          isA<KeepFailure>()
              .having((e) => e.rateLimited, 'rateLimited', isTrue)
              .having((e) => e.conflict, 'conflict', isFalse),
        ),
      );
    });

    test('409 is a conflict with the server text', () async {
      final fake = FakeHttpClient()
        ..statusCode = 409
        ..body = _error('CONFLICT', '대화가 종료돼 메시지를 만들 수 없어요.');

      await expectLater(
        _repo(fake).makeGreeting('k-1'),
        throwsA(
          isA<KeepFailure>()
              .having((e) => e.conflict, 'conflict', isTrue)
              .having((e) => e.message, 'message', '대화가 종료돼 메시지를 만들 수 없어요.'),
        ),
      );
    });
  });
  // `_PartialUpdate`는 생성된 DTO의 `toJson`을 덮어써 칸을 직접 고른다. 서버가 PATCH 칸을 더하면 생성 DTO가 바뀌는데,
  // 그때 이 덮어쓰기가 새 칸을 조용히 빼 버리지 않게 칸 목록을 고정한다. 이 시험이 깨지면 `_PartialUpdate`에 그 칸을 더한다.
  test('the generated update dto still has exactly the two fields the '
      'partial update knows', () {
    expect(api.UpdateKeepEntryDto().toJson().keys.toSet(), {
      'availableFrom',
      'hopeFee',
    });
  });
}

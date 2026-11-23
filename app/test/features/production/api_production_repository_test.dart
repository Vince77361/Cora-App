import 'dart:convert';

import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/data/api_production_repository.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiProductionRepository _repo(FakeHttpClient fake) => ApiProductionRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

Map<String, Object?> _json({String myRole = 'CREATOR'}) => {
  'collaborationId': 'col-1',
  'myRole': myRole,
  'termsVersion': 2,
  'title': '출근 전 30초, 오늘의 손목 루틴',
  'brandDecides': ['광고 관계 표시'],
  'creatorDecides': ['도입부와 이야기 흐름'],
  'scenes': ['세안', '옷 고르기', '주얼리 착용'],
  'canEdit': true,
  'canRequestRevision': false,
  'revisionRequested': true,
  'hasUnsharedChanges': true,
  'draftSavedAt': '2026-11-21T03:00:00.000Z',
  'sharedAt': null,
};

String _error(String code, String message) => jsonEncode({
  'error': {'code': code, 'message': message, 'details': null},
});

void main() {
  test('fetch maps the wire fields to the domain model', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_json());

    final g = await _repo(fake).fetchGuide('col-1');

    expect(fake.requests.single.method, 'GET');
    expect(fake.requests.single.url.path, '/collaborations/col-1/guide');
    expect(g.role, CollaborationRole.creator);
    expect(g.termsVersion, 2);
    expect(g.title, '출근 전 30초, 오늘의 손목 루틴');
    expect(g.scenes, ['세안', '옷 고르기', '주얼리 착용']);
    expect(g.brandDecides, ['광고 관계 표시']);
    expect(g.creatorDecides, ['도입부와 이야기 흐름']);
    expect(
      (g.canEdit, g.canRequestRevision, g.revisionRequested),
      (true, false, true),
    );
    expect(g.draftSavedAt, DateTime.utc(2026, 11, 21, 3));
    expect(g.sharedAt, isNull);
    expect(g.revisionPending, isTrue);
  });

  test('a brand response is read-only', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode(_json(myRole: 'COMMISSIONER'));

    final g = await _repo(fake).fetchGuide('col-1');

    expect(g.isBrand, isTrue);
    expect(g.revisionPending, isFalse);
  });

  test('save, review and revision requests hit their endpoints', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_json());
    final repo = _repo(fake);

    await repo.saveGuideDraft('col-1', ['세안', '출근']);
    await repo.requestGuideReview('col-1', ['세안']);
    await repo.requestRevision('col-1');

    final calls = [for (final r in fake.requests) '${r.method} ${r.url.path}'];
    expect(calls, [
      'PUT /collaborations/col-1/guide',
      'POST /collaborations/col-1/guide/review-request',
      'POST /collaborations/col-1/guide/revision-request',
    ]);
  });

  test('a refusal carries the server text only for a 4xx', () async {
    final conflict = FakeHttpClient()
      ..statusCode = 409
      ..body = _error('CONFLICT', '이미 검토를 요청한 방향이에요.');
    await expectLater(
      _repo(conflict).requestGuideReview('col-1', ['세안']),
      throwsA(
        isA<ProductionFailure>()
            .having((e) => e.conflict, 'conflict', isTrue)
            .having((e) => e.message, 'message', '이미 검토를 요청한 방향이에요.'),
      ),
    );

    final missing = FakeHttpClient()
      ..statusCode = 404
      ..body = _error('NOT_FOUND', '찾을 수 없어요.');
    await expectLater(
      _repo(missing).fetchGuide('col-1'),
      throwsA(
        isA<ProductionFailure>().having((e) => e.notFound, 'notFound', isTrue),
      ),
    );

    final broken = FakeHttpClient()
      ..statusCode = 500
      ..body = _error('INTERNAL', 'db password leaked');
    await expectLater(
      _repo(broken).fetchGuide('col-1'),
      throwsA(
        isA<ProductionFailure>().having((e) => e.message, 'message', isNull),
      ),
    );
  });
}

import 'dart:convert';

import 'package:cora/features/reports/data/api_featured_post_report_repository.dart';
import 'package:cora/features/reports/domain/featured_post_report_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiFeaturedPostReportRepository _repo(FakeHttpClient fake) =>
    ApiFeaturedPostReportRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

Map<String, Object?> _sent(FakeHttpClient fake) =>
    jsonDecode((fake.requests.single as dynamic).body as String)
        as Map<String, Object?>;

String _error(String code, String message) =>
    '{"error":{"code":"$code","message":"$message","details":null}}';

void main() {
  test(
    'posts the reason and the trimmed note to the post reports endpoint',
    () async {
      final fake = FakeHttpClient()
        ..statusCode = 201
        ..body = '{"reportId":"r1"}';

      await _repo(
        fake,
      ).report('p1', ReportReason.copyright, note: '  내 영상이에요  ');

      expect(fake.requests.single.method, 'POST');
      expect(fake.requests.single.url.path, '/featured-posts/p1/reports');
      expect(_sent(fake), {'reason': 'COPYRIGHT', 'note': '내 영상이에요'});
    },
  );

  test(
    'maps every reason to its wire value and sends no note for a blank one',
    () async {
      const wire = {
        ReportReason.copyright: 'COPYRIGHT',
        ReportReason.inappropriateContent: 'INAPPROPRIATE_CONTENT',
        ReportReason.spam: 'SPAM',
        ReportReason.other: 'OTHER',
      };
      for (final entry in wire.entries) {
        final fake = FakeHttpClient()
          ..statusCode = 201
          ..body = '{"reportId":"r1"}';

        await _repo(fake).report('p1', entry.key, note: '   ');

        expect(_sent(fake)['reason'], entry.value);
        // 생성된 클라이언트는 비운 칸을 null로 싣는다(서버는 null을 없는 것으로 본다).
        expect(_sent(fake)['note'], isNull);
      }
    },
  );

  test(
    'turns 409 into ReportAlreadyFiled and 404 into ReportTargetMissing',
    () async {
      final conflict = FakeHttpClient()
        ..statusCode = 409
        ..body = _error('CONFLICT', '이미 신고한 콘텐츠예요.');
      await expectLater(
        _repo(conflict).report('p1', ReportReason.spam),
        throwsA(isA<ReportAlreadyFiled>()),
      );

      final missing = FakeHttpClient()
        ..statusCode = 404
        ..body = _error('NOT_FOUND', '대상을 찾을 수 없어요.');
      await expectLater(
        _repo(missing).report('p1', ReportReason.spam),
        throwsA(isA<ReportTargetMissing>()),
      );
    },
  );

  test('turns any other failure into ReportFailure', () async {
    final fake = FakeHttpClient()
      ..statusCode = 500
      ..body = _error('INTERNAL', '서버 문구');

    await expectLater(
      _repo(fake).report('p1', ReportReason.other),
      throwsA(isA<ReportFailure>()),
    );
  });
}

import 'dart:convert';

import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/data/api_production_repository.dart';
import 'package:cora/features/production/domain/draft_comment.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:cora/features/production/domain/draft_version.dart';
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

  group('drafts', () {
    Map<String, Object?> versionJson({
      bool latest = true,
      String blogKind = 'VIDEO',
    }) => {
      'id': 'draft-2',
      'collaborationId': 'c-1',
      'version': 2,
      'submittedAt': '2026-11-22T04:00:00.000Z',
      'isLatest': latest,
      'filesPurged': false,
      'urlsExpireAt': '2026-11-23T01:00:00.000Z',
      'pieces': [
        {
          'pieceIndex': 1,
          'kind': blogKind,
          'fileCode': 'A12',
          'video': {'durationSec': 30, 'url': 'https://files.test/v2.mp4'},
          'images': <String?>[],
          'bodyText': null,
        },
      ],
      'comments': [
        {
          'id': 'c1',
          'authorName': '모아 스튜디오',
          'authorRole': 'COMMISSIONER',
          'createdAt': '2026-11-22T05:00:00.000Z',
          'mine': false,
          'pieceIndex': 1,
          'positionKind': blogKind == 'VIDEO' ? 'SECOND' : 'IMAGE',
          'position': 3,
          'text': '좋아요',
        },
      ],
      'approval': {
        'creatorAdConfirmed': true,
        'brandAdConfirmed': false,
        'approvedAt': null,
        'approvedFileCodes': <String>[],
      },
      'canComment': true,
      'canConfirmAd': true,
      'canApprove': false,
    };

    test('maps the overview and sorts versions by number', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'format': 'CARD_NEWS',
          'pieces': 1,
          'maxVersions': 2,
          'usedVersions': 2,
          'exhausted': true,
          'canUpload': false,
          'canAllowExtra': true,
          'uploading': {
            'draftId': 'up-1',
            'version': 3,
            'createdAt': '2026-11-22T06:00:00.000Z',
          },
          'versions': [
            {
              'id': 'd2',
              'version': 2,
              'submittedAt': '2026-11-22T04:00:00.000Z',
              'approvedAt': null,
              'fileCodes': ['A12'],
            },
            {
              'id': 'd1',
              'version': 1,
              'submittedAt': '2026-11-21T04:00:00.000Z',
              'approvedAt': '2026-11-21T09:00:00.000Z',
              'fileCodes': ['A07'],
            },
          ],
        });

      final o = await _repo(fake).fetchOverview('col-1');

      expect(fake.requests.single.url.path, '/collaborations/col-1/drafts');
      expect(o.format, DraftFormat.cardNews);
      expect((o.exhausted, o.canUpload, o.canAllowExtra), (true, false, true));
      expect(o.uploading!.draftId, 'up-1');
      expect(o.versions.map((v) => v.version), [1, 2]);
      expect(o.latest!.id, 'd2');
      expect(o.nextVersion, 3);
    });

    test(
      'creating a version sends the manifest and maps the upload targets',
      () async {
        final fake = FakeHttpClient()
          ..statusCode = 201
          ..body = jsonEncode({
            'draftId': 'up-1',
            'version': 1,
            'uploads': [
              {
                'fileId': 'f1',
                'path': 'col/v1/p1/1-abc.mov',
                'endpoint':
                    'https://proj.test/storage/v1/upload/resumable/sign/drafts/col/v1/p1/1-abc.mov',
                'token': 'tok',
                'expiresAt': '2026-11-23T02:00:00.000Z',
              },
            ],
            'uploadedFileIds': [],
          });

        final up = await _repo(fake).createVersion('col-1', const [
          PieceManifest(
            pieceIndex: 1,
            durationSec: 31,
            files: [
              FileManifest(contentType: 'video/quicktime', sizeBytes: 999),
            ],
          ),
        ]);

        final req = fake.requests.single as dynamic;
        expect(req.method, 'POST');
        expect(req.url.path, '/collaborations/col-1/drafts');
        final sent = jsonDecode(req.body as String) as Map<String, dynamic>;
        expect(sent['pieces'][0]['pieceIndex'], 1);
        expect(sent['pieces'][0]['durationSec'], 31);
        expect(sent['pieces'][0]['files'][0], {
          'contentType': 'video/quicktime',
          'sizeBytes': 999,
        });
        final t = up.targets.single;
        expect(up.draftId, 'up-1');
        expect(t.draftId, 'up-1');
        expect(t.fileId, 'f1');
        expect(t.token, 'tok');
        expect(t.contentType, 'video/quicktime');
        expect(t.expiresAt, DateTime.utc(2026, 11, 23, 2));
      },
    );

    test(
      'reads a version with signed urls, comments and the approval state',
      () async {
        final fake = FakeHttpClient()..body = jsonEncode(versionJson());

        final v = await _repo(fake).fetchVersion('draft-2');

        expect(fake.requests.single.url.path, '/drafts/draft-2');
        expect(v.version, 2);
        // 알림이 판본 id만 알려 줄 때 협업 현황을 읽을 수 있게 서버가 협업 id를 함께 준다.
        expect(v.collaborationId, 'c-1');
        expect(v.pieces.single.videoUrl, 'https://files.test/v2.mp4');
        expect(v.pieces.single.durationSec, 30);
        expect(v.pieces.single.fileCode, 'A12');
        expect(v.urlsExpireAt, DateTime.utc(2026, 11, 23, 1));
        expect(v.approval.creatorAdConfirmed, isTrue);
        expect(v.comments.single.anchor, const Anchor.second(1, 3));
        expect(v.comments.single.authorRole, CollaborationRole.commissioner);
        expect(v.canComment, isTrue);
      },
    );

    test(
      'splits image comments into card news and blog anchors by the piece kind',
      () async {
        final card = await _repo(
          FakeHttpClient()..body = jsonEncode(versionJson(blogKind: 'IMAGES')),
        ).fetchVersion('d');
        final blog = await _repo(
          FakeHttpClient()..body = jsonEncode(versionJson(blogKind: 'BLOG')),
        ).fetchVersion('d');

        expect(card.comments.single.anchor, const Anchor.cardImage(1, 3));
        expect(blog.comments.single.anchor, const Anchor.blogImage(1, 3));
      },
    );

    test(
      'comment, ad disclosure, approve and allow-extra hit their endpoints',
      () async {
        final fake = FakeHttpClient()..body = jsonEncode(versionJson());
        final repo = _repo(fake);

        fake.body = jsonEncode((versionJson()['comments']! as List).first);
        await repo.comment(
          'draft-2',
          const CommentInput(anchor: Anchor.second(1, 12), text: '여기요'),
        );
        fake.body = jsonEncode(versionJson());
        await repo.setAdDisclosure('draft-2', true);
        await repo.approve('draft-2', 2);

        final calls = [
          for (final r in fake.requests) '${r.method} ${r.url.path}',
        ];
        expect(calls, [
          'POST /drafts/draft-2/comments',
          'PUT /drafts/draft-2/ad-disclosure',
          'POST /drafts/draft-2/approve',
        ]);
        final comment = jsonDecode(
          (fake.requests[0] as dynamic).body as String,
        );
        expect(comment, {
          'pieceIndex': 1,
          'positionKind': 'SECOND',
          'position': 12,
          'text': '여기요',
        });
        expect(jsonDecode((fake.requests[1] as dynamic).body as String), {
          'confirmed': true,
        });
        expect(jsonDecode((fake.requests[2] as dynamic).body as String), {
          'version': 2,
        });
      },
    );

    test(
      'a STALE_VERSION answer becomes StaleDraftVersion with the latest draft',
      () async {
        final fake = FakeHttpClient()
          ..statusCode = 409
          ..body = jsonEncode({
            'error': {
              'code': 'STALE_VERSION',
              'message': '이전 판본이라 승인할 수 없어요',
              'details': {'latestVersion': 3, 'latestDraftId': 'draft-3'},
            },
          });

        await expectLater(
          _repo(fake).approve('draft-2', 2),
          throwsA(
            isA<StaleDraftVersion>()
                .having((e) => e.latestVersion, 'latestVersion', 3)
                .having((e) => e.latestDraftId, 'latestDraftId', 'draft-3'),
          ),
        );
      },
    );

    test('abandon and reissue use their endpoints', () async {
      final fake = FakeHttpClient()
        ..statusCode = 204
        ..body = '';
      await _repo(fake).abandon('draft-2');
      expect(fake.requests.single.method, 'DELETE');
      expect(fake.requests.single.url.path, '/drafts/draft-2');

      final fake2 = FakeHttpClient()
        ..body = jsonEncode({
          'draftId': 'draft-2',
          'version': 2,
          'uploads': [],
          'uploadedFileIds': ['f1'],
        });
      final again = await _repo(fake2).reissueTokens('draft-2');
      expect(fake2.requests.single.url.path, '/drafts/draft-2/upload-tokens');
      // 이미 다 올라간 파일은 토큰 없이 id로만 온다.
      expect(again.targets, isEmpty);
      expect(again.uploadedFileIds, ['f1']);
    });

    test('contentTypeOfPath reads the extension the server chose', () {
      expect(contentTypeOfPath('c/v1/p1/1-a.mp4'), 'video/mp4');
      expect(contentTypeOfPath('c/v1/p1/1-a.mov'), 'video/quicktime');
      expect(contentTypeOfPath('c/v1/p1/1-a.png'), 'image/png');
      expect(contentTypeOfPath('c/v1/p1/1-a.heic'), 'image/heic');
      expect(contentTypeOfPath('c/v1/p1/1-a.jpg'), 'image/jpeg');
    });
  });
}

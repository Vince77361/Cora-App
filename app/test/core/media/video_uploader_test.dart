import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:cora/core/media/media_preparer.dart';
import 'package:cora/core/media/video_uploader.dart';
import 'package:cora/core/network/resumable_upload.dart';
import 'package:cora/core/network/resumable_upload_support.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

const _tusEndpoint =
    'https://proj.test/storage/v1/upload/resumable/sign/portfolio/featured-videos/u1/abc.mp4';

/// 손으로 쓴 가짜 서버: 앱 서버의 `POST /uploads/featured-video`와 Supabase의 TUS(만들기·HEAD·PATCH)를 함께 흉내 낸다.
class _FakeServer extends http.BaseClient {
  int issueStatus = 201;
  final received = <int>[];
  final tusRequests = <http.BaseRequest>[];
  Map<String, dynamic>? issueBody;

  /// 설정하면 첫 PATCH가 이 Completer가 끝날 때까지(또는 요청이 끊길 때까지) 기다린다.
  Completer<void>? holdFirstPatch;
  bool _held = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final url = request.url;
    if (url.host == 'api.test') {
      issueBody =
          jsonDecode((request as http.Request).body) as Map<String, dynamic>;
      final body = issueStatus == 201
          ? jsonEncode({
              'path': 'featured-videos/u1/abc.mp4',
              'endpoint': _tusEndpoint,
              'token': 'signed-token',
              'expiresAt': '2026-12-04T12:00:00.000Z',
            })
          : '{"error":{"code":"RATE_LIMITED","message":"잠시 뒤에","details":null}}';
      return http.StreamedResponse(
        Stream.value(utf8.encode(body)),
        issueStatus,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    }
    tusRequests.add(request);
    switch (request.method) {
      case 'POST':
        return _empty(request, 201, {
          'location': '/storage/v1/upload/resumable/sign/up1',
        });
      case 'HEAD':
        return _empty(request, 200, {'upload-offset': '${received.length}'});
      default:
        final hold = holdFirstPatch;
        if (hold != null && !_held) {
          _held = true;
          final abort = request is http.AbortableRequest
              ? request.abortTrigger
              : null;
          await Future.any([hold.future, ?abort]);
          if (abort != null && !hold.isCompleted) {
            throw http.RequestAbortedException(url);
          }
        }
        final bytes = (request as http.Request).bodyBytes;
        received.addAll(bytes);
        return _empty(request, 204, {'upload-offset': '${received.length}'});
    }
  }

  http.StreamedResponse _empty(
    http.BaseRequest request,
    int status,
    Map<String, String> headers,
  ) => http.StreamedResponse(
    const Stream.empty(),
    status,
    headers: headers,
    request: request,
  );
}

class _OnlineConnectivity implements ConnectivityMonitor {
  @override
  Future<bool> isOnline() async => true;

  @override
  Stream<bool> get changes => const Stream.empty();
}

ApiFeaturedVideoUploader _uploader(_FakeServer server, {int chunk = 4}) {
  final client = api.ApiClient(basePath: 'http://api.test')..client = server;
  return ApiFeaturedVideoUploader(
    uploads: api.UploadsApi(client),
    httpClient: server,
    engine: ResumableUploader(
      client: server,
      store: MemoryUploadRecordStore(),
      connectivity: _OnlineConnectivity(),
      reissue: (_) async => null,
      chunkSize: chunk,
      retryInterval: const Duration(milliseconds: 10),
    ),
  );
}

Future<File> _file(List<int> bytes) async {
  final dir = await Directory.systemTemp.createTemp('video_uploader_test');
  addTearDown(() => dir.delete(recursive: true));
  return File('${dir.path}/v.mp4')..writeAsBytesSync(bytes);
}

void main() {
  test(
    'issues an mp4 upload, creates the TUS upload in portfolio, sends the file in chunks',
    () async {
      final server = _FakeServer();
      final bytes = List<int>.generate(10, (i) => i + 1);
      final file = await _file(bytes);
      final progress = <double>[];

      final path = await _uploader(server).upload(
        filePath: file.path,
        sizeBytes: bytes.length,
        onProgress: progress.add,
      );

      expect(path, 'featured-videos/u1/abc.mp4');
      expect(server.issueBody, {'contentType': 'video/mp4', 'sizeBytes': 10});
      expect(server.received, bytes);
      final create = server.tusRequests.first;
      expect(create.method, 'POST');
      expect(create.url.toString(), _tusEndpoint);
      expect(create.headers['x-signature'], 'signed-token');
      expect(create.headers['Upload-Length'], '10');
      final metadata = {
        for (final pair in create.headers['Upload-Metadata']!.split(','))
          pair.split(' ')[0]: utf8.decode(base64.decode(pair.split(' ')[1])),
      };
      expect(metadata['bucketName'], 'portfolio');
      expect(metadata['objectName'], 'featured-videos/u1/abc.mp4');
      expect(metadata['contentType'], 'video/mp4');
      expect(progress.last, 1.0);
      expect(progress.where((p) => p > 0 && p < 1), isNotEmpty);
    },
  );

  test('rejects a video over 100MB before calling the server', () async {
    final server = _FakeServer();

    await expectLater(
      _uploader(server).upload(
        filePath: 'unused.mp4',
        sizeBytes: MediaLimits.maxVideoBytes + 1,
      ),
      throwsA(isA<MediaTooLargeException>()),
    );
    expect(server.issueBody, isNull);
    expect(server.tusRequests, isEmpty);
  });

  test(
    'reports a rate limit when the upload address is refused with 429',
    () async {
      final server = _FakeServer()..issueStatus = 429;
      final file = await _file([1, 2, 3]);

      await expectLater(
        _uploader(server).upload(filePath: file.path, sizeBytes: 3),
        throwsA(
          isA<FeaturedVideoUploadException>().having(
            (e) => e.isRateLimited,
            'isRateLimited',
            isTrue,
          ),
        ),
      );
    },
  );

  test('stops without finishing when cancelled during the upload', () async {
    final server = _FakeServer()..holdFirstPatch = Completer<void>();
    final file = await _file(List<int>.filled(12, 7));
    final uploader = _uploader(server);

    final result = uploader.upload(filePath: file.path, sizeBytes: 12);
    final expectation = expectLater(
      result,
      throwsA(isA<FeaturedVideoUploadCancelledException>()),
    );
    // 첫 조각을 보내는 중에 취소한다.
    while (server.tusRequests.where((r) => r.method == 'PATCH').isEmpty) {
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }
    await uploader.cancel();
    await expectation;

    expect(server.received, isEmpty);
  });

  test('does not keep the file in memory: reads it chunk by chunk', () async {
    // 6MB 조각 한도 안에서 한 조각씩만 읽는다(파일 전체 크기와 무관). 조각이 4바이트인 이 시험에서 PATCH가 여러 번이다.
    final server = _FakeServer();
    final bytes = Uint8List.fromList(List<int>.filled(9, 3));
    final file = await _file(bytes);

    await _uploader(server).upload(filePath: file.path, sizeBytes: 9);

    final patches = server.tusRequests.where((r) => r.method == 'PATCH');
    expect(patches.length, 3);
  });
}

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cora/features/production/data/supabase_resumable_draft_uploader.dart';
import 'package:cora/features/production/data/upload_support.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'draft_fakes.dart';

const _endpoint = 'https://proj.test/storage/v1/upload/resumable';

/// 손으로 쓴 가짜 TUS 서버. 올리기마다 받은 바이트를 모으고, 테스트가 끊김·만료·잊음을 일으킨다.
class FakeTusServer {
  final uploads = <String, List<int>>{};
  final lengths = <String, int>{};
  final metadata = <String, String>{};
  final log = <String>[];
  final patchOffsets = <int>[];
  final seenTokens = <String>[];

  /// true면 모든 요청이 연결 오류로 실패한다.
  bool offline = false;

  /// 이 토큰만 받는다. 비어 있으면 모두 받는다.
  Set<String> validTokens = {};

  /// 이 횟수만큼 PATCH가 5xx로 답한다.
  int failPatchesWith500 = 0;

  /// 첫 PATCH가 끝나면 호출한다(테스트가 중간에 상황을 바꾸게).
  void Function()? afterFirstPatch;
  int _next = 0;

  MockClient get client => MockClient((req) async {
    if (offline) throw const SocketException('offline');
    final token = req.headers['x-signature'] ?? '';
    seenTokens.add(token);
    if (validTokens.isNotEmpty && !validTokens.contains(token)) {
      return http.Response('', 401);
    }
    final path = req.url.path;
    switch (req.method) {
      case 'POST':
        log.add('POST');
        final id = 'up${_next++}';
        uploads[id] = [];
        lengths[id] = int.parse(req.headers['Upload-Length']!);
        metadata[id] = req.headers['Upload-Metadata']!;
        return http.Response(
          '',
          201,
          headers: {'location': '/storage/v1/upload/resumable/$id'},
        );
      case 'HEAD':
        log.add('HEAD');
        final id = path.split('/').last;
        final data = uploads[id];
        if (data == null) return http.Response('', 404);
        return http.Response(
          '',
          200,
          headers: {'upload-offset': '${data.length}'},
        );
      case 'PATCH':
        final id = path.split('/').last;
        final data = uploads[id];
        if (data == null) return http.Response('', 404);
        if (failPatchesWith500 > 0) {
          failPatchesWith500--;
          return http.Response('', 503);
        }
        final offset = int.parse(req.headers['Upload-Offset']!);
        if (offset != data.length) return http.Response('', 409);
        log.add('PATCH');
        patchOffsets.add(offset);
        data.addAll(req.bodyBytes);
        final first = patchOffsets.length == 1;
        final response = http.Response(
          '',
          204,
          headers: {'upload-offset': '${data.length}'},
        );
        if (first) afterFirstPatch?.call();
        return response;
    }
    return http.Response('', 405);
  });

  void forgetAll() {
    uploads.clear();
  }
}

UploadTarget _target({String token = 'tok-1', String fileId = 'file-1'}) =>
    UploadTarget(
      draftId: 'draft-up',
      fileId: fileId,
      path: 'col/v1/p1/1-abc.mp4',
      endpoint: _endpoint,
      token: token,
      expiresAt: DateTime.utc(2026, 11, 23, 2),
      contentType: 'video/mp4',
    );

late Directory _dir;

File _file(int bytes, {String name = 'clip.mp4'}) {
  final f = File('${_dir.path}/$name');
  f.writeAsBytesSync(List.generate(bytes, (i) => i % 251));
  return f;
}

SupabaseResumableDraftUploader _uploader(
  FakeTusServer server,
  InMemoryUploadRecordStore store,
  FakeConnectivity connectivity, {
  Future<UploadTarget?> Function(UploadTarget)? reissue,
  int chunk = 10,
  Duration retry = const Duration(milliseconds: 20),
}) => SupabaseResumableDraftUploader(
  client: server.client,
  store: store,
  connectivity: connectivity,
  reissue: reissue ?? (_) async => null,
  chunkSize: chunk,
  retryInterval: retry,
  requestTimeout: const Duration(seconds: 2),
);

Future<void> _until(bool Function() cond) async {
  for (var i = 0; i < 400; i++) {
    if (cond()) return;
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
  throw TimeoutException('condition not met');
}

void main() {
  setUp(() => _dir = Directory.systemTemp.createTempSync('tus_test'));
  tearDown(() => _dir.deleteSync(recursive: true));

  test('uses six megabyte chunks by default', () {
    expect(SupabaseResumableDraftUploader.defaultChunkSize, 6 * 1024 * 1024);
  });

  test(
    'creates the upload with signed metadata and sends 10-byte chunks',
    () async {
      final server = FakeTusServer();
      final store = InMemoryUploadRecordStore();
      final file = _file(25);
      final uploader = _uploader(server, store, FakeConnectivity());

      final events = await uploader.upload(_target(), file.path).toList();

      expect(server.log.first, 'POST');
      expect(server.patchOffsets, [0, 10, 20]);
      expect(server.uploads['up0'], file.readAsBytesSync());
      expect(server.lengths['up0'], 25);
      expect(server.seenTokens.toSet(), {'tok-1'});
      final meta = {
        for (final p in server.metadata['up0']!.split(','))
          p.split(' ').first: utf8.decode(base64.decode(p.split(' ').last)),
      };
      expect(meta['bucketName'], 'drafts');
      expect(meta['objectName'], 'col/v1/p1/1-abc.mp4');
      expect(meta['contentType'], 'video/mp4');
      expect(events.last.state, UploadState.done);
      expect(events.last.sentBytes, 25);
      expect(events.last.totalBytes, 25);
      expect(
        events.map((e) => e.sentBytes).toList(),
        orderedEquals([...events.map((e) => e.sentBytes)]..sort()),
      );
      expect(
        store.records,
        isEmpty,
        reason: 'a finished upload leaves no record',
      );
    },
  );

  test(
    'pauses when the connection drops and resumes from the last acknowledged offset',
    () async {
      final server = FakeTusServer();
      final connectivity = FakeConnectivity();
      final store = InMemoryUploadRecordStore();
      final file = _file(35);
      // 첫 조각이 닿은 직후 연결이 끊긴다(비행기 모드).
      server.afterFirstPatch = () => server.offline = true;
      final events = <UploadProgress>[];
      final uploader = _uploader(server, store, connectivity);
      final sub = uploader.upload(_target(), file.path).listen(events.add);

      await _until(() => events.any((e) => e.state == UploadState.paused));
      final paused = events.firstWhere((e) => e.state == UploadState.paused);
      expect(paused.sentBytes, 10);
      expect(store.records['file-1']!.offset, 10);

      server.offline = false;
      connectivity.set(true);
      await _until(() => events.last.state == UploadState.done);

      // 이미 받은 0~10은 다시 보내지 않는다.
      expect(server.patchOffsets, [0, 10, 20, 30]);
      expect(server.uploads['up0'], file.readAsBytesSync());
      expect(server.log.where((l) => l == 'POST'), hasLength(1));
      await sub.cancel();
    },
  );

  test(
    'pauses at once when the connectivity monitor reports offline mid-upload',
    () async {
      final server = FakeTusServer();
      final connectivity = FakeConnectivity();
      final file = _file(30);
      final events = <UploadProgress>[];
      server.afterFirstPatch = () => connectivity.set(false);
      final sub = _uploader(
        server,
        InMemoryUploadRecordStore(),
        connectivity,
      ).upload(_target(), file.path).listen(events.add);

      await _until(() => events.any((e) => e.state == UploadState.paused));
      expect(events.where((e) => e.state == UploadState.paused), hasLength(1));
      // 연결이 없는 동안에는 요청을 더 보내지 않는다.
      final patchesWhilePaused = server.patchOffsets.length;
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(server.patchOffsets.length, patchesWhilePaused);

      connectivity.set(true);
      await _until(() => events.last.state == UploadState.done);
      await sub.cancel();
    },
  );

  test('resumes after an app restart from the stored upload url', () async {
    final server = FakeTusServer();
    final store = InMemoryUploadRecordStore();
    final file = _file(25);
    // 앱이 꺼지기 전: 첫 조각까지 받은 올리기가 서버와 기기에 남아 있다.
    server.uploads['old'] = [...file.readAsBytesSync().sublist(0, 10)];
    server.lengths['old'] = 25;
    store.records['file-1'] = const UploadRecord(
      url: '$_endpoint/old',
      totalBytes: 25,
      offset: 10,
    );
    final uploader = _uploader(server, store, FakeConnectivity());

    final events = await uploader.upload(_target(), file.path).toList();

    expect(server.log, isNot(contains('POST')), reason: 'no new upload');
    expect(server.log.first, 'HEAD');
    expect(server.patchOffsets, [10, 20]);
    expect(server.uploads['old'], file.readAsBytesSync());
    expect(events.last.state, UploadState.done);
  });

  test(
    'reissues the token and resumes when the stored token expired',
    () async {
      final server = FakeTusServer()..validTokens = {'tok-1'};
      final store = InMemoryUploadRecordStore();
      final file = _file(25);
      // 첫 조각이 닿은 뒤 토큰이 만료된다.
      server.afterFirstPatch = () => server.validTokens = {'tok-2'};
      final reissued = <UploadTarget>[];
      final uploader = _uploader(
        server,
        store,
        FakeConnectivity(),
        reissue: (expired) async {
          reissued.add(expired);
          return expired.withToken('tok-2', DateTime.utc(2026, 11, 23, 4));
        },
      );

      final events = await uploader.upload(_target(), file.path).toList();

      expect(reissued.single.fileId, 'file-1');
      expect(reissued.single.token, 'tok-1');
      expect(server.patchOffsets, [0, 10, 20]);
      expect(server.uploads['up0'], file.readAsBytesSync());
      expect(events.last.state, UploadState.done);
    },
  );

  test('fails when the token expired and no new token can be had', () async {
    final server = FakeTusServer()..validTokens = {'other'};
    final events = await _uploader(
      server,
      InMemoryUploadRecordStore(),
      FakeConnectivity(),
    ).upload(_target(), _file(25).path).toList();
    expect(events.last.state, UploadState.failed);
    expect(server.patchOffsets, isEmpty);
  });

  test('restarts only that file when the server forgot the upload', () async {
    final server = FakeTusServer();
    final store = InMemoryUploadRecordStore();
    final file = _file(25);
    // 다른 파일의 기록은 건드리지 않는다.
    const other = UploadRecord(url: '$_endpoint/zzz', totalBytes: 5, offset: 5);
    store.records['file-2'] = other;
    store.records['file-1'] = const UploadRecord(
      url: '$_endpoint/gone',
      totalBytes: 25,
      offset: 10,
    );
    final uploader = _uploader(server, store, FakeConnectivity());

    final events = await uploader.upload(_target(), file.path).toList();

    expect(server.log.where((l) => l == 'POST'), hasLength(1));
    expect(server.patchOffsets, [0, 10, 20]);
    expect(events.last.state, UploadState.done);
    expect(store.records['file-2'], same(other));
  });

  test('gives up after repeated server errors', () async {
    final server = FakeTusServer()..failPatchesWith500 = 99;
    final events = await SupabaseResumableDraftUploader(
      client: server.client,
      store: InMemoryUploadRecordStore(),
      connectivity: FakeConnectivity(),
      reissue: (_) async => null,
      chunkSize: 10,
      retryInterval: const Duration(milliseconds: 5),
      maxServerRetries: 2,
    ).upload(_target(), _file(25).path).toList();
    expect(events.last.state, UploadState.failed);
  });

  test('cancel stops the upload and forgets the stored url', () async {
    final server = FakeTusServer();
    final store = InMemoryUploadRecordStore();
    final connectivity = FakeConnectivity();
    final file = _file(35);
    server.afterFirstPatch = () => server.offline = true;
    final events = <UploadProgress>[];
    final uploader = _uploader(server, store, connectivity);
    final done = Completer<void>();
    uploader
        .upload(_target(), file.path)
        .listen(events.add, onDone: done.complete);

    await _until(() => events.any((e) => e.state == UploadState.paused));
    await uploader.cancel('file-1');
    await done.future.timeout(const Duration(seconds: 2));

    expect(store.records, isEmpty);
    expect(events.last.state, UploadState.paused);
  });

  test('fails when the local file is missing', () async {
    final events = await _uploader(
      FakeTusServer(),
      InMemoryUploadRecordStore(),
      FakeConnectivity(),
    ).upload(_target(), '${_dir.path}/nope.mp4').toList();
    expect(events.single.state, UploadState.failed);
  });
}

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cora/features/production/data/supabase_resumable_draft_uploader.dart';
import 'package:cora/features/production/data/upload_support.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'draft_fakes.dart';

// 서버가 주는 완성된 TUS 생성 주소(서명 업로드: `…/upload/resumable/sign/{버킷}/{객체 경로}`). 실제 Supabase로 확인한 모양이다.
const _endpoint =
    'https://proj.test/storage/v1/upload/resumable/sign/drafts/col/v1/p1/1-abc.mp4';

/// 손으로 쓴 가짜 TUS 서버. 올리기마다 받은 바이트를 모으고, 테스트가 끊김·만료·잊음·어긋남·응답 유실·정체를 일으킨다.
class FakeTusServer {
  final uploads = <String, List<int>>{};
  final lengths = <String, int>{};
  final metadata = <String, String>{};
  final log = <String>[];
  final patchOffsets = <int>[];
  final seenTokens = <String>[];
  final hosts = <String>[];

  /// 요청마다 (메서드, 주소). 만들기가 서버가 준 주소로 가고 이어 올리기가 Location으로 가는지 본다.
  final requests = <(String, Uri)>[];

  /// true면 모든 요청이 연결 오류로 실패한다.
  bool offline = false;

  /// 이 토큰만 받는다. 비어 있으면 모두 받는다.
  Set<String> validTokens = {};

  /// 틀리거나 만료된 토큰에 주는 상태. 실제 Supabase는 401/403이 아니라 400(`signature verification failed`)을 준다.
  int invalidTokenStatus = 401;

  /// 이 횟수만큼 PATCH가 5xx로 답한다.
  int failPatchesWith500 = 0;

  /// 만들기(POST)가 이 상태로 답한다.
  int? createStatus;

  /// 앞으로 올 PATCH가 차례로 이 상태로 답한다(조각은 저장하지 않는다).
  final patchStatuses = <int>[];

  /// 모든 PATCH가 이 상태로 답한다(조각은 저장하지 않는다).
  int? alwaysPatchStatus;

  /// true면 PATCH가 204로 답하지만 위치가 늘지 않는다(조각을 저장하지 않는다).
  bool patchWithoutProgress = false;

  /// 이 횟수만큼 PATCH의 조각을 저장한 뒤 응답이 유실된다(연결 오류).
  int loseResponseAfterPatch = 0;

  /// 만들기가 돌려주는 `Location`. 비우면 이 서버의 상대 주소다.
  String? locationOverride;

  /// true면 다음 PATCH가 끝나지 않는다(취소돼야 끝난다).
  bool hangNextPatch = false;
  int abortedRequests = 0;

  /// PATCH를 이만큼 늦게 받는다(느린 회선).
  Duration patchDelay = Duration.zero;
  int patchRequests = 0;

  /// 첫 PATCH가 끝나면 호출한다(테스트가 중간에 상황을 바꾸게).
  void Function()? afterFirstPatch;

  /// 조각을 저장할 때마다 몇 번째인지(1부터) 알린다.
  void Function(int count)? afterPatch;
  int _next = 0;

  late final http.Client client = _ServerClient(this);

  Future<http.Response> _handle(
    http.Request req,
    Future<void>? abortTrigger,
  ) async {
    if (offline) throw const SocketException('offline');
    hosts.add(req.url.host);
    requests.add((req.method, req.url));
    final token = req.headers['x-signature'] ?? '';
    seenTokens.add(token);
    if (validTokens.isNotEmpty && !validTokens.contains(token)) {
      return http.Response('', invalidTokenStatus);
    }
    final path = req.url.path;
    switch (req.method) {
      case 'POST':
        log.add('POST');
        if (createStatus != null) return http.Response('', createStatus!);
        final id = 'up${_next++}';
        uploads[id] = [];
        lengths[id] = int.parse(req.headers['Upload-Length']!);
        metadata[id] = req.headers['Upload-Metadata']!;
        return http.Response(
          '',
          201,
          headers: {
            'location':
                locationOverride ?? '/storage/v1/upload/resumable/sign/$id',
          },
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
        patchRequests++;
        final id = path.split('/').last;
        final data = uploads[id];
        if (data == null) return http.Response('', 404);
        if (hangNextPatch) {
          hangNextPatch = false;
          // 끝나지 않는 요청. 앱이 포기하며 취소하면 실제 클라이언트처럼 예외로 끝난다.
          if (abortTrigger != null) {
            await abortTrigger;
            abortedRequests++;
            throw http.RequestAbortedException(req.url);
          }
          await Completer<void>().future;
        }
        if (patchDelay > Duration.zero) await Future<void>.delayed(patchDelay);
        if (patchStatuses.isNotEmpty) {
          return http.Response('', patchStatuses.removeAt(0));
        }
        if (alwaysPatchStatus != null) {
          return http.Response('', alwaysPatchStatus!);
        }
        if (failPatchesWith500 > 0) {
          failPatchesWith500--;
          return http.Response('', 503);
        }
        final offset = int.parse(req.headers['Upload-Offset']!);
        if (offset != data.length) return http.Response('', 409);
        if (patchWithoutProgress) {
          return http.Response(
            '',
            204,
            headers: {'upload-offset': '${data.length}'},
          );
        }
        log.add('PATCH');
        patchOffsets.add(offset);
        data.addAll(req.bodyBytes);
        if (loseResponseAfterPatch > 0) {
          loseResponseAfterPatch--;
          throw const SocketException('response lost');
        }
        afterPatch?.call(patchOffsets.length);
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
  }

  void forgetAll() {
    uploads.clear();
  }
}

/// 원래 요청(취소 신호가 든 `AbortableRequest`)을 그대로 받아 가짜 서버에 넘기는 클라이언트.
class _ServerClient extends http.BaseClient {
  _ServerClient(this.server);

  final FakeTusServer server;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final bytes = await request.finalize().toBytes();
    final copy = http.Request(request.method, request.url)
      ..headers.addAll(request.headers)
      ..bodyBytes = bytes;
    final trigger = request is http.Abortable ? request.abortTrigger : null;
    final response = await server._handle(copy, trigger);
    return http.StreamedResponse(
      Stream.value(response.bodyBytes),
      response.statusCode,
      headers: response.headers,
      request: request,
    );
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
  Duration timeout = const Duration(seconds: 2),
  int minBytesPerSecond = 1000000,
}) => SupabaseResumableDraftUploader(
  client: server.client,
  store: store,
  connectivity: connectivity,
  reissue: reissue ?? (_) async => null,
  chunkSize: chunk,
  retryInterval: retry,
  requestTimeout: timeout,
  minBytesPerSecond: minBytesPerSecond,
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

  group('review fixes', () {
    test('stops reissuing after two fruitless token refreshes', () async {
      final server = FakeTusServer()..validTokens = {'good'};
      var reissued = 0;
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
        // 새 토큰도 늘 거절된다(헤더 가정이 틀린 경우).
        reissue: (expired) async {
          reissued++;
          return expired.withToken('still-bad', DateTime.utc(2026, 11, 23, 4));
        },
      ).upload(_target(), _file(25).path).toList();

      expect(events.last.state, UploadState.failed);
      expect(reissued, 2);
      expect(server.patchOffsets, isEmpty);
    });

    test('a token refresh that makes progress resets the budget', () async {
      final server = FakeTusServer()..validTokens = {'tok-1'};
      // 조각을 하나 올릴 때마다 토큰이 만료된다: 재발급이 네 번이어도 그때마다 진행이 있었으니 끝까지 간다.
      var gen = 1;
      server.afterPatch = (n) {
        if (n < 5) {
          gen++;
          server.validTokens = {'tok-$gen'};
        }
      };
      var reissued = 0;
      final file = _file(50);
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
        reissue: (expired) async {
          reissued++;
          return expired.withToken('tok-$gen', DateTime.utc(2026, 11, 23, 4));
        },
      ).upload(_target(), file.path).toList();

      expect(events.last.state, UploadState.done);
      expect(reissued, 4);
      expect(server.uploads['up0'], file.readAsBytesSync());
    });

    test('fails at once when creating the upload answers 409', () async {
      final server = FakeTusServer()..createStatus = 409;
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
      ).upload(_target(), _file(25).path).toList();

      expect(events.last.state, UploadState.failed);
      expect(server.log.where((l) => l == 'POST'), hasLength(1));
    });

    test(
      'gives up after three offset mismatches in a row and waits between them',
      () async {
        final server = FakeTusServer()..alwaysPatchStatus = 409;
        final started = DateTime.now();
        final events = await _uploader(
          server,
          InMemoryUploadRecordStore(),
          FakeConnectivity(),
          retry: const Duration(milliseconds: 40),
        ).upload(_target(), _file(25).path).toList();

        expect(events.last.state, UploadState.failed);
        expect(server.patchRequests, 4);
        // 다시 해 보기 전에 대기한다(바쁜 루프가 아니다).
        expect(
          DateTime.now().difference(started),
          greaterThanOrEqualTo(const Duration(milliseconds: 100)),
        );
      },
    );

    test('counts a 204 that does not move the offset as a mismatch', () async {
      final server = FakeTusServer()..patchWithoutProgress = true;
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
      ).upload(_target(), _file(25).path).toList();

      expect(events.last.state, UploadState.failed);
      expect(server.patchRequests, 4);
    });

    test(
      'recovers when a PATCH response is lost but the server kept the chunk',
      () async {
        final server = FakeTusServer()..loseResponseAfterPatch = 1;
        final file = _file(35);
        final events = await _uploader(
          server,
          InMemoryUploadRecordStore(),
          FakeConnectivity(),
        ).upload(_target(), file.path).toList();

        expect(events.any((e) => e.state == UploadState.paused), isTrue);
        expect(events.last.state, UploadState.done);
        // 서버가 받은 첫 조각을 HEAD가 알려 주므로 다시 보내지 않는다.
        expect(server.patchOffsets, [0, 10, 20, 30]);
        expect(server.uploads['up0'], file.readAsBytesSync());
      },
    );

    test(
      'aborts the request it gave up on and then resumes from the server offset',
      () async {
        final server = FakeTusServer()..hangNextPatch = true;
        final file = _file(25);
        final events = <UploadProgress>[];
        final sub = _uploader(
          server,
          InMemoryUploadRecordStore(),
          FakeConnectivity(),
          timeout: const Duration(milliseconds: 40),
        ).upload(_target(), file.path).listen(events.add);

        await _until(
          () => events.isNotEmpty && events.last.state == UploadState.done,
        );

        expect(events.any((e) => e.state == UploadState.paused), isTrue);
        // 포기한 요청이 유령으로 남지 않게 취소 신호를 보냈다.
        expect(server.abortedRequests, 1);
        expect(server.patchOffsets, [0, 10, 20]);
        expect(server.uploads['up0'], file.readAsBytesSync());
        await sub.cancel();
      },
    );

    test('waits longer for a bigger chunk on a slow line', () async {
      final server = FakeTusServer()
        ..patchDelay = const Duration(milliseconds: 150);
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
        timeout: const Duration(milliseconds: 30),
        // 10바이트 조각에 30ms + 10 / 20초 = 530ms를 준다.
        minBytesPerSecond: 20,
      ).upload(_target(), _file(25).path).toList();

      expect(events.any((e) => e.state == UploadState.paused), isFalse);
      expect(events.last.state, UploadState.done);
    });

    test('treats 423 and 408 as server trouble and retries', () async {
      final server = FakeTusServer()..patchStatuses.addAll([423, 408]);
      final file = _file(25);
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
      ).upload(_target(), file.path).toList();

      expect(events.last.state, UploadState.done);
      expect(server.uploads['up0'], file.readAsBytesSync());
    });

    test('never sends the token to a Location on another host', () async {
      final server = FakeTusServer()
        ..locationOverride = 'https://evil.test/steal/up0';
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
      ).upload(_target(), _file(25).path).toList();

      expect(events.last.state, UploadState.failed);
      expect(server.hosts.toSet(), {'proj.test'});
    });

    test(
      'creates at the endpoint the server gave and continues at the Location',
      () async {
        final server = FakeTusServer();
        final events = await _uploader(
          server,
          InMemoryUploadRecordStore(),
          FakeConnectivity(),
        ).upload(_target(), _file(25).path).toList();

        expect(events.last.state, UploadState.done);
        expect(server.requests.first.$1, 'POST');
        expect(server.requests.first.$2.toString(), _endpoint);
        // 이어 올리기(HEAD 없이 PATCH 3번)는 모두 응답의 Location으로 간다.
        final rest = server.requests.skip(1);
        expect(rest.map((r) => r.$1).toSet(), {'PATCH'});
        expect(rest.map((r) => r.$2.path).toSet(), {
          '/storage/v1/upload/resumable/sign/up0',
        });
        expect(server.seenTokens.toSet(), {'tok-1'});
      },
    );

    test(
      'reissues the token when the server answers 400 for a rejected signature',
      () async {
        // 실제 Supabase는 만료·틀린 서명에 400을 준다(401/403이 아니다).
        final server = FakeTusServer()
          ..validTokens = {'tok-1'}
          ..invalidTokenStatus = 400;
        server.afterFirstPatch = () => server.validTokens = {'tok-2'};
        var reissued = 0;
        final file = _file(35);
        final events = await _uploader(
          server,
          InMemoryUploadRecordStore(),
          FakeConnectivity(),
          reissue: (expired) async {
            reissued++;
            return expired.withToken('tok-2', DateTime.utc(2026, 11, 23, 4));
          },
        ).upload(_target(), file.path).toList();

        expect(events.last.state, UploadState.done);
        expect(reissued, 1);
        expect(server.uploads['up0'], file.readAsBytesSync());
      },
    );

    test('follows a Location on the same host', () async {
      final server = FakeTusServer()
        ..locationOverride =
            'https://proj.test/storage/v1/upload/resumable/sign/up0';
      final events = await _uploader(
        server,
        InMemoryUploadRecordStore(),
        FakeConnectivity(),
      ).upload(_target(), _file(25).path).toList();
      expect(events.last.state, UploadState.done);
    });

    test(
      'leaves no record behind when cancelled during a slow write',
      () async {
        final server = FakeTusServer();
        final store = InMemoryUploadRecordStore()
          ..writeDelay = const Duration(milliseconds: 40);
        final done = Completer<void>();
        final uploader = _uploader(server, store, FakeConnectivity());
        uploader
            .upload(_target(), _file(35).path)
            .listen((_) {}, onDone: done.complete);

        // 만들기 뒤 첫 기록 쓰기가 진행 중일 때 취소한다.
        await _until(() => server.log.contains('POST'));
        await uploader.cancel('file-1');
        await done.future.timeout(const Duration(seconds: 2));
        await Future<void>.delayed(const Duration(milliseconds: 120));

        expect(store.records, isEmpty);
      },
    );
  });
}

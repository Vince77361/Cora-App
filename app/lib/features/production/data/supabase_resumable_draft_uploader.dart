// 공개 이름 인자(client 등)를 비공개 필드로 받는 생성자라 이니셜라이징 포맬을 쓸 수 없다.
// ignore_for_file: prefer_initializing_formals

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../domain/draft_uploader.dart';
import 'upload_support.dart';

/// 서명된 올리기 토큰이 만료돼 새로 받아야 한다. 새 [UploadTarget]을 못 받으면 null.
typedef TokenReissuer = Future<UploadTarget?> Function(UploadTarget expired);

/// Supabase Storage의 이어 올리기(TUS 1.0.0, `/storage/v1/upload/resumable`)로 초안 파일을 올린다.
///
/// 프로토콜(Supabase 문서와 서버 포트 `StoragePort.createResumableUpload`의 값):
/// 1. `POST endpoint` — `Upload-Length`, `Upload-Metadata`(`bucketName`·`objectName`·`contentType`·`cacheControl`을
///    base64로), 서명 토큰을 `x-signature` 헤더로. 201과 `Location`(올리기 주소)을 받는다.
/// 2. `HEAD 올리기 주소` — `Upload-Offset`(서버가 받은 위치)을 읽는다. 이어 올릴 때마다 먼저 한다.
/// 3. `PATCH 올리기 주소` — `Upload-Offset`부터 6MB 조각을 보낸다(Supabase는 6MB 조각을 요구한다). 204와 새
///    `Upload-Offset`을 받는다.
///
/// **실제 Supabase로는 확인하지 못했다**(개발 Supabase의 전역 한도와 실기기 없음, 보고서 참고): 서명 토큰을 보내는
/// 헤더 이름(`x-signature`), 서명 토큰으로 HEAD·PATCH도 되는지, 만료·미등록 올리기에 대한 상태 코드(401/403,
/// 404/410)는 가정이다. 이 가정은 [_headers]와 [_statusKind] 두 곳에 모아 두어 다르면 한 곳만 고친다.
///
/// 연결이 끊기면(소켓 오류, 시간 초과, 연결 상태 알림) [UploadState.paused]를 내보내고 마지막으로 받은 위치부터
/// 잇는다. 토큰이 만료되면(401/403) [TokenReissuer]로 새 토큰을 받아 잇는다. 서버가 올리기를 모르면(404/410) 그
/// 파일만 처음부터 다시 올린다. 앱을 껐다 켜면 [UploadRecordStore]의 올리기 주소로 잇는다.
class SupabaseResumableDraftUploader implements DraftUploader {
  SupabaseResumableDraftUploader({
    required http.Client client,
    required UploadRecordStore store,
    required ConnectivityMonitor connectivity,
    required TokenReissuer reissue,
    this.chunkSize = defaultChunkSize,
    this.requestTimeout = const Duration(seconds: 60),
    this.retryInterval = const Duration(seconds: 10),
    this.maxServerRetries = 5,
  }) : _client = client,
       _store = store,
       _connectivity = connectivity,
       _reissue = reissue;

  /// Supabase가 요구하는 조각 크기(6MB).
  static const defaultChunkSize = 6 * 1024 * 1024;

  /// 초안 버킷 이름. 서버 `DRAFTS_BUCKET`과 같다.
  static const bucket = 'drafts';

  final http.Client _client;
  final UploadRecordStore _store;
  final ConnectivityMonitor _connectivity;
  final TokenReissuer _reissue;
  final int chunkSize;
  final Duration requestTimeout;

  /// 연결이 그대로인데 요청이 실패했을 때(서버 쪽 일시 오류) 다시 해 보기 전에 기다리는 시간.
  final Duration retryInterval;

  /// 서버가 5xx로 연달아 답할 때 포기하기까지 횟수.
  final int maxServerRetries;

  final _jobs = <String, _Job>{};

  @override
  Future<void> cancel(String fileId) async {
    _jobs[fileId]?.cancel();
    await _store.clear(fileId);
  }

  @override
  Stream<UploadProgress> upload(UploadTarget target, String localFilePath) {
    // 같은 파일의 이전 올리기가 남아 있으면 멈추고 새로 시작한다.
    _jobs[target.fileId]?.cancel();
    final job = _Job();
    _jobs[target.fileId] = job;
    return _run(job, target, localFilePath).whereNotCancelled();
  }

  Stream<UploadProgress> _run(
    _Job job,
    UploadTarget initial,
    String path,
  ) async* {
    var target = initial;
    final fileId = target.fileId;
    UploadProgress progress(int sent, int total, UploadState state) =>
        UploadProgress(
          fileId: fileId,
          sentBytes: sent,
          totalBytes: total,
          state: state,
        );

    final file = File(path);
    final int total;
    try {
      total = await file.length();
    } on FileSystemException {
      await _store.clear(fileId);
      yield progress(0, 0, UploadState.failed);
      return;
    }

    final connectivitySub = _connectivity.changes.listen(job.onConnectivity);
    try {
      var record = await _store.read(fileId);
      // 다른 파일이 같은 id로 남은 기록은 믿지 않는다(크기가 다르면 버린다).
      if (record != null && record.totalBytes != total) {
        await _store.clear(fileId);
        record = null;
      }
      var url = record?.url;
      var offset = record?.offset ?? 0;
      var restarts = 0;
      var serverFailures = 0;
      // 같은 멈춤 알림을 연달아 내보내지 않는다(연결이 안 돌아오는 동안 다시 해 보는 바퀴마다).
      var paused = false;
      yield progress(offset, total, UploadState.running);

      while (!job.cancelled) {
        try {
          if (!await _connectivity.isOnline()) throw const _Offline();
          var active = url;
          if (active == null) {
            active = await _guard<String>(job, _create(target, total));
            url = active;
            offset = 0;
            await _store.write(
              fileId,
              UploadRecord(url: active, totalBytes: total, offset: 0),
            );
            paused = false;
            yield progress(0, total, UploadState.running);
          } else {
            // 이어 올릴 때는 늘 서버가 가진 위치부터다(보낸 조각이 닿았는지 모를 수 있다).
            final serverOffset = await _guard<int>(job, _head(active, target));
            if (serverOffset != offset) {
              offset = serverOffset;
              await _store.write(
                fileId,
                UploadRecord(url: active, totalBytes: total, offset: offset),
              );
            }
            paused = false;
            yield progress(offset, total, UploadState.running);
          }

          while (offset < total && !job.cancelled) {
            final length = total - offset < chunkSize
                ? total - offset
                : chunkSize;
            final chunk = await _read(file, offset, length);
            offset = await _guard<int>(
              job,
              _patch(active, target, offset, chunk),
            );
            serverFailures = 0;
            await _store.write(
              fileId,
              UploadRecord(url: active, totalBytes: total, offset: offset),
            );
            paused = false;
            yield progress(offset, total, UploadState.running);
          }
          if (job.cancelled) return;
          await _store.clear(fileId);
          yield progress(total, total, UploadState.done);
          return;
        } on _Offline {
          if (!paused) {
            paused = true;
            yield progress(offset, total, UploadState.paused);
          }
          await _waitForConnection(job);
        } on _TokenExpired {
          final fresh = await _reissueOrNull(target);
          if (fresh == null) {
            yield progress(offset, total, UploadState.failed);
            return;
          }
          target = fresh;
        } on _UploadGone {
          // 서버가 이 올리기를 잊었다(24시간이 지났거나 지워짐). 그 파일만 처음부터.
          await _store.clear(fileId);
          url = null;
          offset = 0;
          if (++restarts > 2) {
            yield progress(0, total, UploadState.failed);
            return;
          }
          paused = false;
          yield progress(0, total, UploadState.running);
        } on _OffsetMismatch {
          // 보낸 위치가 서버와 어긋났다. 다음 바퀴의 HEAD가 서버의 위치로 맞춘다.
        } on _ServerTrouble {
          if (++serverFailures > maxServerRetries) {
            yield progress(offset, total, UploadState.failed);
            return;
          }
          if (!paused) {
            paused = true;
            yield progress(offset, total, UploadState.paused);
          }
          await _waitForConnection(job, retryOnly: true);
        } on _Rejected {
          yield progress(offset, total, UploadState.failed);
          return;
        }
      }
    } finally {
      await connectivitySub.cancel();
      if (identical(_jobs[fileId], job)) _jobs.remove(fileId);
    }
  }

  Future<UploadTarget?> _reissueOrNull(UploadTarget expired) async {
    try {
      return await _reissue(expired);
    } catch (_) {
      return null;
    }
  }

  /// 요청 하나를 연결 끊김·취소와 겨룬다. 끊기면 [_Offline]을 던져 위에서 일시 정지로 바꾼다.
  Future<T> _guard<T>(_Job job, Future<T> request) async {
    final guarded = request.timeout(
      requestTimeout,
      onTimeout: () => throw const _Offline(),
    );
    try {
      return await Future.any<T>([
        guarded,
        job.offlineSignal.future.then<T>((_) => throw const _Offline()),
        job.cancelSignal.future.then<T>((_) => throw const _Cancelled()),
      ]);
    } on SocketException {
      throw const _Offline();
    } on http.ClientException {
      throw const _Offline();
    } on TimeoutException {
      throw const _Offline();
    } on HandshakeException {
      throw const _Offline();
    }
  }

  /// 연결이 돌아오거나 [retryInterval]이 지나기를 기다린다. [retryOnly]면 연결 알림은 보지 않고 시간만 기다린다.
  Future<void> _waitForConnection(_Job job, {bool retryOnly = false}) async {
    job.resetOffline();
    final wake = Completer<void>();
    final timer = Timer(retryInterval, () {
      if (!wake.isCompleted) wake.complete();
    });
    StreamSubscription<bool>? sub;
    if (!retryOnly) {
      sub = _connectivity.changes.listen((online) {
        if (online && !wake.isCompleted) wake.complete();
      });
    }
    try {
      await Future.any([wake.future, job.cancelSignal.future]);
    } finally {
      timer.cancel();
      await sub?.cancel();
      // 기다리는 동안 온 끊김 알림은 이미 처리했다. 남겨 두면 다음 요청이 바로 끊긴 것으로 처리된다.
      job.resetOffline();
    }
  }

  // ---- 프로토콜 ----

  /// 서명 토큰을 보내는 헤더. **가정**: `x-signature`(서버 포트 주석과 Supabase 서명 업로드의 방식). 실제와 다르면
  /// 여기만 고친다.
  Map<String, String> _headers(UploadTarget target) => {
    'Tus-Resumable': '1.0.0',
    'x-signature': target.token,
  };

  /// 응답 상태를 우리 판단으로 바꾼다. **가정**: 만료·권한 없음은 401/403, 올리기를 모름은 404/410, 위치 어긋남은 409.
  void _statusKind(http.BaseResponse r) {
    final s = r.statusCode;
    if (s >= 200 && s < 300) return;
    if (s == 401 || s == 403) throw const _TokenExpired();
    if (s == 404 || s == 410) throw const _UploadGone();
    if (s == 409) throw const _OffsetMismatch();
    if (s == 429 || s >= 500) throw const _ServerTrouble();
    throw const _Rejected();
  }

  Future<String> _create(UploadTarget target, int total) async {
    final request = http.Request('POST', Uri.parse(target.endpoint))
      ..headers.addAll({
        ..._headers(target),
        'Upload-Length': '$total',
        'Upload-Metadata': _metadata({
          'bucketName': bucket,
          'objectName': target.path,
          'contentType': target.contentType,
          'cacheControl': '3600',
        }),
      });
    final response = await _client.send(request);
    await response.stream.drain<void>();
    try {
      _statusKind(response);
    } on _UploadGone {
      // 만들기에서 404/410은 주소가 틀렸다는 뜻이라 되풀이해도 소용없다.
      throw const _Rejected();
    }
    final location = response.headers['location'];
    if (location == null || location.isEmpty) throw const _Rejected();
    return Uri.parse(target.endpoint).resolve(location).toString();
  }

  Future<int> _head(String url, UploadTarget target) async {
    final request = http.Request('HEAD', Uri.parse(url))
      ..headers.addAll(_headers(target));
    final response = await _client.send(request);
    await response.stream.drain<void>();
    _statusKind(response);
    final offset = int.tryParse(response.headers['upload-offset'] ?? '');
    if (offset == null || offset < 0) throw const _UploadGone();
    return offset;
  }

  Future<int> _patch(
    String url,
    UploadTarget target,
    int offset,
    Uint8List chunk,
  ) async {
    final request = http.Request('PATCH', Uri.parse(url))
      ..headers.addAll({
        ..._headers(target),
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': '$offset',
      })
      ..bodyBytes = chunk;
    final response = await _client.send(request);
    await response.stream.drain<void>();
    _statusKind(response);
    final next = int.tryParse(response.headers['upload-offset'] ?? '');
    // 서버가 새 위치를 안 주면 보낸 만큼 받았다고 보지 않고 다음 바퀴의 HEAD로 확인한다.
    if (next == null) throw const _OffsetMismatch();
    return next;
  }

  static String _metadata(Map<String, String> values) => values.entries
      .map((e) => '${e.key} ${base64.encode(utf8.encode(e.value))}')
      .join(',');

  static Future<Uint8List> _read(File file, int offset, int length) async {
    final raf = await file.open();
    try {
      await raf.setPosition(offset);
      return await raf.read(length);
    } finally {
      await raf.close();
    }
  }
}

/// 올리기 하나의 취소·연결 알림을 모은 상태.
class _Job {
  bool cancelled = false;
  final cancelSignal = Completer<void>();
  Completer<void> offlineSignal = Completer<void>();

  void cancel() {
    cancelled = true;
    if (!cancelSignal.isCompleted) cancelSignal.complete();
  }

  void onConnectivity(bool online) {
    if (!online && !offlineSignal.isCompleted) offlineSignal.complete();
  }

  void resetOffline() {
    if (offlineSignal.isCompleted) offlineSignal = Completer<void>();
  }
}

extension on Stream<UploadProgress> {
  /// 취소되면 [_Cancelled]를 삼키고 스트림을 닫는다.
  Stream<UploadProgress> whereNotCancelled() async* {
    try {
      await for (final p in this) {
        yield p;
      }
    } on _Cancelled {
      return;
    }
  }
}

class _Offline implements Exception {
  const _Offline();
}

class _Cancelled implements Exception {
  const _Cancelled();
}

class _TokenExpired implements Exception {
  const _TokenExpired();
}

class _UploadGone implements Exception {
  const _UploadGone();
}

class _OffsetMismatch implements Exception {
  const _OffsetMismatch();
}

class _ServerTrouble implements Exception {
  const _ServerTrouble();
}

class _Rejected implements Exception {
  const _Rejected();
}

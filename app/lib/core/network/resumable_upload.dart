// 공개 이름 인자(client 등)를 비공개 필드로 받는 생성자라 이니셜라이징 포맬을 쓸 수 없다.
// ignore_for_file: prefer_initializing_formals

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'resumable_upload_support.dart';

/// 이어 올리기로 올릴 파일 하나. 서버가 올리기를 만들 때 준 값을 그대로 담는다.
class ResumableTarget {
  const ResumableTarget({
    required this.key,
    required this.bucket,
    required this.path,
    required this.endpoint,
    required this.token,
    required this.contentType,
  });

  /// 올리기 기록·취소를 가르는 이름(파일 하나당 하나, 초안은 파일 id).
  final String key;

  /// 저장소 버킷(`drafts`, `portfolio`). TUS 메타데이터의 `bucketName`이다.
  final String bucket;

  /// 버킷 안의 객체 경로(서버가 정한다).
  final String path;

  /// 서버가 준 완성된 TUS 생성 주소.
  final String endpoint;

  /// 서명된 올리기 토큰(2시간). 비밀값이라 기기에 저장하지 않고 로그에 남기지 않는다.
  final String token;
  final String contentType;

  ResumableTarget withToken(String token) => ResumableTarget(
    key: key,
    bucket: bucket,
    path: path,
    endpoint: endpoint,
    token: token,
    contentType: contentType,
  );
}

/// 서명된 올리기 토큰이 만료돼 새로 받아야 한다. 새 토큰을 못 받으면 null.
typedef ResumableTokenReissuer =
    Future<ResumableTarget?> Function(ResumableTarget expired);

enum ResumableState { running, paused, done, failed }

/// 파일 하나의 올리기 진행. [sentBytes]는 서버가 받았다고 확인한 바이트 수다.
class ResumableProgress {
  const ResumableProgress({
    required this.key,
    required this.sentBytes,
    required this.totalBytes,
    required this.state,
  });

  final String key;
  final int sentBytes;
  final int totalBytes;
  final ResumableState state;

  @override
  bool operator ==(Object other) =>
      other is ResumableProgress &&
      other.key == key &&
      other.sentBytes == sentBytes &&
      other.totalBytes == totalBytes &&
      other.state == state;

  @override
  int get hashCode => Object.hash(key, sentBytes, totalBytes, state);

  @override
  String toString() =>
      'ResumableProgress($key, $sentBytes/$totalBytes, $state)';
}

/// Supabase Storage의 이어 올리기(TUS 1.0.0)로 파일을 올린다. 서명 업로드 토큰을 쓰므로 주소가 일반 올리기와 다르다.
/// 초안(`drafts`)과 대표 게시물 영상(`portfolio`)이 함께 쓰는 공용 엔진이라 버킷은 [ResumableTarget]이 정한다.
///
/// 프로토콜(실제 개발 Supabase로 확인한 값, 서버 포트 `StoragePort.createResumableUpload`):
/// 1. `POST endpoint` — 서버가 준 완성된 생성 주소(`…/upload/resumable/sign/<버킷>/<객체 경로>`)다. 앱은 Supabase
///    경로 규칙을 모르고 이 주소를 그대로 쓴다. `Upload-Length`, `Upload-Metadata`(`bucketName`·`objectName`·
///    `contentType`·`cacheControl`을 base64로), 서명 토큰을 `x-signature` 헤더로. 201과 `Location`(올리기 주소)을 받는다.
///    (`/upload/resumable`에 보내면 400, `Authorization`으로 보내면 403이다.)
/// 2. `HEAD Location` — `Upload-Offset`(서버가 받은 위치)을 읽는다. 이어 올릴 때마다 먼저 한다. 같은 `x-signature`가
///    필요하다(없으면 400).
/// 3. `PATCH Location` — `Upload-Offset`부터 6MB 조각을 보낸다(Supabase는 6MB 조각을 요구한다). 204와 새
///    `Upload-Offset`을 받는다.
///
/// `Location`은 토큰과 묶여 있지 않다: 토큰을 새로 받아도(재발급) 같은 `Location`에 이어 올릴 수 있다. 그래서 앱을 껐다
/// 켜도 저장한 `Location`으로 잇고 토큰만 새로 받으면 된다.
///
/// **상태 코드**: 틀리거나 만료된 서명은 401/403이 아니라 **400**(`signature verification failed` 등)이다. 만료 자체를
/// 2시간 기다려 확인하지는 못했다([_statusKind] 참고). 이 가정은 [_headers]와 [_statusKind] 두 곳에 모아 두어 다르면
/// 한 곳만 고친다.
///
/// 연결이 끊기면(소켓 오류, 시간 초과, 연결 상태 알림) [ResumableState.paused]를 내보내고 마지막으로 받은 위치부터
/// 잇는다. 토큰이 거절되면(400/401/403) [TokenReissuer]로 새 토큰을 받아 잇는다. 서버가 올리기를 모르면(404/410) 그
/// 파일만 처음부터 다시 올린다. 앱을 껐다 켜면 [UploadRecordStore]의 올리기 주소로 잇는다.
class ResumableUploader {
  ResumableUploader({
    required http.Client client,
    required UploadRecordStore store,
    required ConnectivityMonitor connectivity,
    required ResumableTokenReissuer reissue,
    this.chunkSize = defaultChunkSize,
    this.requestTimeout = const Duration(seconds: 30),
    this.retryInterval = const Duration(seconds: 10),
    this.maxServerRetries = 5,
    this.minBytesPerSecond = 32 * 1024,
    this.maxTokenRetries = 2,
    this.maxMismatches = 3,
  }) : _client = client,
       _store = store,
       _connectivity = connectivity,
       _reissue = reissue;

  /// Supabase가 요구하는 조각 크기(6MB).
  static const defaultChunkSize = 6 * 1024 * 1024;

  final http.Client _client;
  final UploadRecordStore _store;
  final ConnectivityMonitor _connectivity;
  final ResumableTokenReissuer _reissue;
  final int chunkSize;

  /// 요청 하나에 주는 기본 제한시간. 조각을 보내는 요청에는 조각 크기를 [minBytesPerSecond]로 나눈 시간을 더한다
  /// (6MB가 느린 회선에서 끝내 안 끝나는 일이 없게).
  final Duration requestTimeout;

  /// 연결이 그대로인데 요청이 실패했을 때(서버 쪽 일시 오류) 다시 해 보기 전에 기다리는 시간.
  final Duration retryInterval;

  /// 서버가 5xx로 연달아 답할 때 포기하기까지 횟수.
  final int maxServerRetries;

  /// 조각 하나에 줄 제한시간을 정하는 최소 속도(바이트/초). 기본 32KiB/s라 6MB 조각은 30초 + 192초를 받는다.
  final int minBytesPerSecond;

  /// 진행 없이 토큰을 새로 받는 연속 횟수의 한도. 새 토큰도 거절되면(헤더 가정이 틀린 경우) 여기서 멈춘다.
  final int maxTokenRetries;

  /// 진행 없이 위치가 어긋나는 연속 횟수의 한도.
  final int maxMismatches;

  final _jobs = <String, _Job>{};

  /// 올리기를 멈추고 저장한 올리기 주소를 버린다.
  Future<void> cancel(String key) async {
    _jobs[key]?.cancel();
    await _store.clear(key);
  }

  /// [localFilePath]의 파일을 [target]으로 올린다. 끝나면([ResumableState.done]) 또는 되돌릴 수 없게 실패하면
  /// ([ResumableState.failed]) 스트림이 닫힌다. 취소되면 아무 알림 없이 닫힌다. 같은 파일을 다시 부르면 저장한 위치부터
  /// 잇는다. 파일은 6MB 조각씩 읽어 보낸다(통째로 메모리에 올리지 않는다).
  Stream<ResumableProgress> upload(
    ResumableTarget target,
    String localFilePath,
  ) {
    // 같은 파일의 이전 올리기가 남아 있으면 멈추고 새로 시작한다.
    _jobs[target.key]?.cancel();
    final job = _Job();
    _jobs[target.key] = job;
    return _run(job, target, localFilePath).whereNotCancelled();
  }

  Stream<ResumableProgress> _run(
    _Job job,
    ResumableTarget initial,
    String path,
  ) async* {
    var target = initial;
    final key = target.key;
    ResumableProgress progress(int sent, int total, ResumableState state) =>
        ResumableProgress(
          key: key,
          sentBytes: sent,
          totalBytes: total,
          state: state,
        );

    final file = File(path);
    final int total;
    try {
      total = await file.length();
    } on FileSystemException {
      await _store.clear(key);
      yield progress(0, 0, ResumableState.failed);
      return;
    }

    final connectivitySub = _connectivity.changes.listen(job.onConnectivity);
    try {
      var record = await _store.read(key);
      // 다른 파일이 같은 id로 남은 기록은 믿지 않는다(크기가 다르면 버린다).
      if (record != null && record.totalBytes != total) {
        await _store.clear(key);
        record = null;
      }
      var url = record?.url;
      var offset = record?.offset ?? 0;
      var restarts = 0;
      var serverFailures = 0;
      var tokenRetries = 0;
      var mismatches = 0;
      // 같은 멈춤 알림을 연달아 내보내지 않는다(연결이 안 돌아오는 동안 다시 해 보는 바퀴마다).
      var paused = false;
      yield progress(offset, total, ResumableState.running);

      while (!job.cancelled) {
        try {
          if (!await _connectivity.isOnline()) throw const _Offline();
          var active = url;
          if (active == null) {
            active = await _guard<String>(
              job,
              (abort) => _create(target, total, abort),
            );
            url = active;
            offset = 0;
            tokenRetries = 0;
            await _persist(
              job,
              key,
              UploadRecord(url: active, totalBytes: total, offset: 0),
            );
            paused = false;
            yield progress(0, total, ResumableState.running);
          } else {
            // 이어 올릴 때는 늘 서버가 가진 위치부터다(보낸 조각이 닿았는지 모를 수 있다).
            final serverOffset = await _guard<int>(
              job,
              (abort) => _head(active!, target, abort),
            );
            if (serverOffset != offset) {
              offset = serverOffset;
              await _persist(
                job,
                key,
                UploadRecord(url: active, totalBytes: total, offset: offset),
              );
            }
            paused = false;
            yield progress(offset, total, ResumableState.running);
          }

          while (offset < total && !job.cancelled) {
            final length = total - offset < chunkSize
                ? total - offset
                : chunkSize;
            final chunk = await _read(file, offset, length);
            final sentFrom = offset;
            offset = await _guard<int>(
              job,
              (abort) => _patch(active!, target, sentFrom, chunk, abort),
              bytes: chunk.length,
            );
            // 위치가 앞으로 갔다: 진행이다. 연속 실패 셈을 모두 되돌린다.
            serverFailures = 0;
            tokenRetries = 0;
            mismatches = 0;
            await _persist(
              job,
              key,
              UploadRecord(url: active, totalBytes: total, offset: offset),
            );
            paused = false;
            yield progress(offset, total, ResumableState.running);
          }
          if (job.cancelled) return;
          await _store.clear(key);
          yield progress(total, total, ResumableState.done);
          return;
        } on _Offline {
          if (!paused) {
            paused = true;
            yield progress(offset, total, ResumableState.paused);
          }
          await _waitForConnection(job);
        } on _TokenExpired {
          // 진행 없이 연달아 거절되면 새 토큰도 소용없다(헤더 가정이 틀렸거나 토큰이 경로와 맞지 않음).
          if (tokenRetries >= maxTokenRetries) {
            yield progress(offset, total, ResumableState.failed);
            return;
          }
          tokenRetries++;
          final fresh = await _reissueOrNull(target);
          if (fresh == null) {
            yield progress(offset, total, ResumableState.failed);
            return;
          }
          target = fresh;
        } on _UploadGone {
          // 서버가 이 올리기를 잊었다(24시간이 지났거나 지워짐). 그 파일만 처음부터.
          await _store.clear(key);
          url = null;
          offset = 0;
          if (++restarts > 2) {
            yield progress(0, total, ResumableState.failed);
            return;
          }
          paused = false;
          yield progress(0, total, ResumableState.running);
        } on _OffsetMismatch {
          // 보낸 위치가 서버와 어긋났다. 다음 바퀴의 HEAD가 서버의 위치로 맞추지만, 진행 없이 되풀이되면 포기하고 그
          // 사이에는 쉰다(바쁜 루프가 아니게).
          if (++mismatches > maxMismatches) {
            yield progress(offset, total, ResumableState.failed);
            return;
          }
          await _waitForConnection(job, retryOnly: true);
        } on _ServerTrouble {
          if (++serverFailures > maxServerRetries) {
            yield progress(offset, total, ResumableState.failed);
            return;
          }
          if (!paused) {
            paused = true;
            yield progress(offset, total, ResumableState.paused);
          }
          await _waitForConnection(job, retryOnly: true);
        } on _Rejected {
          yield progress(offset, total, ResumableState.failed);
          return;
        }
      }
    } finally {
      await connectivitySub.cancel();
      if (identical(_jobs[key], job)) _jobs.remove(key);
    }
  }

  Future<ResumableTarget?> _reissueOrNull(ResumableTarget expired) async {
    try {
      return await _reissue(expired);
    } catch (_) {
      return null;
    }
  }

  /// 요청 하나를 제한시간·연결 끊김·취소와 겨룬다. 끊기면 [_Offline]을 던져 위에서 일시 정지로 바꾼다. 포기한 요청은
  /// `abort` 신호로 실제로 끊는다(`http`의 `AbortableRequest`): 끊지 않으면 앞 요청이 서버에서 계속 돌아 다음 요청과
  /// 겹친다. [bytes]는 보내는 바이트로, 제한시간에 크기만큼 더한다.
  Future<T> _guard<T>(
    _Job job,
    Future<T> Function(Future<void> abort) request, {
    int bytes = 0,
  }) async {
    final abort = Completer<void>();
    final limit =
        requestTimeout +
        Duration(milliseconds: bytes * 1000 ~/ math.max(1, minBytesPerSecond));
    try {
      final guarded = request(
        abort.future,
      ).timeout(limit, onTimeout: () => throw const _Offline());
      return await Future.any<T>([
        guarded,
        job.offlineSignal.future.then<T>((_) => throw const _Offline()),
        job.cancelSignal.future.then<T>((_) => throw const _Cancelled()),
      ]);
    } catch (error) {
      if (!abort.isCompleted) abort.complete();
      if (error is SocketException ||
          error is http.ClientException ||
          error is TimeoutException ||
          error is HandshakeException) {
        throw const _Offline();
      }
      rethrow;
    }
  }

  /// 기록을 쓴다. 취소됐으면 쓰지 않고, 쓰는 사이 취소됐으면 남은 기록을 지운다.
  Future<void> _persist(_Job job, String key, UploadRecord record) async {
    if (job.cancelled) return;
    await _store.write(key, record);
    if (job.cancelled) await _store.clear(key);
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

  /// 서명 토큰을 보내는 헤더. 실제 개발 Supabase로 확인했다: 만들기·HEAD·PATCH 모두 `x-signature`다.
  Map<String, String> _headers(ResumableTarget target) => {
    'Tus-Resumable': '1.0.0',
    'x-signature': target.token,
  };

  /// 응답 상태를 우리 판단으로 바꾼다. 틀린·만료된 서명은 실제 Supabase가 **400**으로 거절한다(확인함: 깨진 토큰,
  /// 서명이 틀린 토큰, 헤더 없음 모두 400). 만료된 토큰도 같은 400일 것으로 보지만 2시간 기다려 확인하지 못했다.
  /// 그래서 400도 토큰 문제로 보고 새 토큰으로 다시 해 본다(진행 없이 되풀이되면 [maxTokenRetries]에서 멈춘다).
  /// 401/403(권한 없음)도 같다. 올리기를 모름은 404/410, 위치 어긋남은 409, 서버 일시 문제는 408/423/429/5xx.
  void _statusKind(http.BaseResponse r) {
    final s = r.statusCode;
    if (s >= 200 && s < 300) return;
    if (s == 400 || s == 401 || s == 403) throw const _TokenExpired();
    if (s == 404 || s == 410) throw const _UploadGone();
    if (s == 409) throw const _OffsetMismatch();
    // 408(요청 시간 초과), 423(같은 올리기가 아직 처리 중), 429, 5xx는 서버 쪽 일시 문제다.
    if (s == 408 || s == 423 || s == 429 || s >= 500) {
      throw const _ServerTrouble();
    }
    throw const _Rejected();
  }

  Future<String> _create(
    ResumableTarget target,
    int total,
    Future<void> abort,
  ) async {
    final request =
        http.AbortableRequest(
            'POST',
            Uri.parse(target.endpoint),
            abortTrigger: abort,
          )
          ..headers.addAll({
            ..._headers(target),
            'Upload-Length': '$total',
            'Upload-Metadata': _metadata({
              'bucketName': target.bucket,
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
    } on _OffsetMismatch {
      // 만들기의 409는 같은 객체가 이미 있다는 뜻이다. 되풀이해도 소용없다.
      throw const _Rejected();
    }
    final location = response.headers['location'];
    if (location == null || location.isEmpty) throw const _Rejected();
    final endpoint = Uri.parse(target.endpoint);
    final resolved = endpoint.resolve(location);
    // 서명 토큰을 다른 곳으로 보내지 않는다: 올리기 주소는 만들기 주소와 같은 출처여야 한다.
    if (resolved.scheme != endpoint.scheme ||
        resolved.host != endpoint.host ||
        resolved.port != endpoint.port) {
      throw const _Rejected();
    }
    return resolved.toString();
  }

  Future<int> _head(
    String url,
    ResumableTarget target,
    Future<void> abort,
  ) async {
    final request = http.AbortableRequest(
      'HEAD',
      Uri.parse(url),
      abortTrigger: abort,
    )..headers.addAll(_headers(target));
    final response = await _client.send(request);
    await response.stream.drain<void>();
    _statusKind(response);
    final offset = int.tryParse(response.headers['upload-offset'] ?? '');
    if (offset == null || offset < 0) throw const _UploadGone();
    return offset;
  }

  Future<int> _patch(
    String url,
    ResumableTarget target,
    int offset,
    Uint8List chunk,
    Future<void> abort,
  ) async {
    final request =
        http.AbortableRequest('PATCH', Uri.parse(url), abortTrigger: abort)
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
    // 서버가 새 위치를 안 주거나 위치가 앞으로 가지 않았으면 받았다고 보지 않고 어긋남으로 센다(다음 바퀴의 HEAD가 확인).
    if (next == null || next <= offset) throw const _OffsetMismatch();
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

extension on Stream<ResumableProgress> {
  /// 취소되면 [_Cancelled]를 삼키고 스트림을 닫는다.
  Stream<ResumableProgress> whereNotCancelled() async* {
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

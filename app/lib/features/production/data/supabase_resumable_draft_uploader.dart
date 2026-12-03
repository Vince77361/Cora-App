// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

// 공개 이름 인자(client 등)를 비공개 필드로 받는 생성자라 이니셜라이징 포맬을 쓸 수 없다.
// ignore_for_file: prefer_initializing_formals

import 'package:http/http.dart' as http;

import '../../../core/network/resumable_upload.dart';
import '../domain/draft_uploader.dart';
import 'upload_support.dart';

/// 서명된 올리기 토큰이 만료돼 새로 받아야 한다. 새 [UploadTarget]을 못 받으면 null.
typedef TokenReissuer = Future<UploadTarget?> Function(UploadTarget expired);

/// Supabase Storage의 이어 올리기(TUS 1.0.0)로 초안 파일을 올린다. 프로토콜·상태 코드 판단·재시도는 대표 게시물 영상과 함께
/// 쓰는 공용 엔진 [ResumableUploader](`core/network/resumable_upload.dart`)에 있고, 이 클래스는 초안 타입
/// ([UploadTarget]·[UploadProgress])과 엔진 타입을 옮겨 줄 뿐이다. 초안 버킷은 [bucket]이다.
class SupabaseResumableDraftUploader implements DraftUploader {
  SupabaseResumableDraftUploader({
    required http.Client client,
    required UploadRecordStore store,
    required ConnectivityMonitor connectivity,
    required TokenReissuer reissue,
    int chunkSize = defaultChunkSize,
    Duration requestTimeout = const Duration(seconds: 30),
    Duration retryInterval = const Duration(seconds: 10),
    int maxServerRetries = 5,
    int minBytesPerSecond = 32 * 1024,
    int maxTokenRetries = 2,
    int maxMismatches = 3,
  }) : _reissue = reissue {
    _engine = ResumableUploader(
      client: client,
      store: store,
      connectivity: connectivity,
      reissue: _reissueTarget,
      chunkSize: chunkSize,
      requestTimeout: requestTimeout,
      retryInterval: retryInterval,
      maxServerRetries: maxServerRetries,
      minBytesPerSecond: minBytesPerSecond,
      maxTokenRetries: maxTokenRetries,
      maxMismatches: maxMismatches,
    );
  }

  /// Supabase가 요구하는 조각 크기(6MB).
  static const defaultChunkSize = ResumableUploader.defaultChunkSize;

  /// 초안 버킷 이름. 서버 `DRAFTS_BUCKET`과 같다.
  static const bucket = 'drafts';

  final TokenReissuer _reissue;
  late final ResumableUploader _engine;

  /// 올리는 중인 파일의 가장 최근 [UploadTarget]. 토큰이 거절되면 이것으로 새 토큰을 청한다.
  final _targets = <String, UploadTarget>{};

  @override
  Future<void> cancel(String fileId) => _engine.cancel(fileId);

  @override
  Stream<UploadProgress> upload(UploadTarget target, String localFilePath) {
    _targets[target.fileId] = target;
    return _engine
        .upload(_toResumable(target), localFilePath)
        .map(
          (p) => UploadProgress(
            fileId: p.key,
            sentBytes: p.sentBytes,
            totalBytes: p.totalBytes,
            state: switch (p.state) {
              ResumableState.running => UploadState.running,
              ResumableState.paused => UploadState.paused,
              ResumableState.done => UploadState.done,
              ResumableState.failed => UploadState.failed,
            },
          ),
        );
  }

  Future<ResumableTarget?> _reissueTarget(ResumableTarget expired) async {
    final current = _targets[expired.key];
    if (current == null) return null;
    final fresh = await _reissue(current);
    if (fresh == null) return null;
    _targets[expired.key] = fresh;
    return _toResumable(fresh);
  }

  static ResumableTarget _toResumable(UploadTarget t) => ResumableTarget(
    key: t.fileId,
    bucket: bucket,
    path: t.path,
    endpoint: t.endpoint,
    token: t.token,
    contentType: t.contentType,
  );
}

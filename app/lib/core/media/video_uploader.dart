// 공개 이름 인자(uploads 등)를 비공개 필드로 받는 생성자라 이니셜라이징 포맬을 쓸 수 없다.
// ignore_for_file: prefer_initializing_formals

import 'package:cora_api/api.dart' as api;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../network/api_error.dart';
import '../network/resumable_upload.dart';
import '../network/resumable_upload_support.dart';
import 'media_preparer.dart';

/// 영상을 올리지 못했다. 서버 응답 본문이나 주소는 담지 않는다(주소에 올리기 토큰이 들어 있다).
class FeaturedVideoUploadException implements Exception {
  const FeaturedVideoUploadException({this.isRateLimited = false});

  /// 올리기 주소를 한 시간에 30번 넘게 받으려 했다(429).
  final bool isRateLimited;

  @override
  String toString() =>
      'FeaturedVideoUploadException(rateLimited: $isRateLimited)';
}

/// [FeaturedVideoUploader.cancel]로 멈췄다.
class FeaturedVideoUploadCancelledException implements Exception {
  const FeaturedVideoUploadCancelledException();

  @override
  String toString() => 'FeaturedVideoUploadCancelledException';
}

/// 다시 인코딩한 대표 게시물 영상을 서버 저장소(`portfolio`)에 이어 올리고(TUS), 저장된 위치(`path`)를 돌려주는 포트.
/// 그 `path`를 대표 게시물 저장 요청의 `videoPath`에 담는다.
abstract class FeaturedVideoUploader {
  /// [filePath]의 파일을 올린다. 파일은 조각씩 읽어 보내므로 메모리에 통째로 올리지 않는다. [onProgress]에는 0~1을 준다.
  /// 100MB를 넘으면 서버에 묻지 않고 [MediaTooLargeException], 멈추면 [FeaturedVideoUploadCancelledException],
  /// 그 밖의 실패는 [FeaturedVideoUploadException].
  Future<String> upload({
    required String filePath,
    required int sizeBytes,
    void Function(double)? onProgress,
  });

  /// 올리는 중이면 멈춘다(화면을 나갈 때 묻지 않고 부른다). 아니면 아무 일도 없다.
  Future<void> cancel();
}

/// 기본값은 일부러 던진다. main.dart가 [ApiFeaturedVideoUploader]로, 테스트가 가짜로 바꿔 끼운다.
final featuredVideoUploaderProvider = Provider<FeaturedVideoUploader>(
  (ref) => throw UnimplementedError(
    'featuredVideoUploaderProvider must be overridden',
  ),
);

/// 서버에서 이어 올리기 주소·토큰(`createFeaturedVideoUpload`)을 받고, 공용 TUS 엔진([ResumableUploader])으로 파일을 보낸다.
/// 토큰은 2시간 유효하고 한 번 받은 경로에 묶여 있어(새로 받으면 경로가 달라진다) 거절돼도 다시 받지 않고 실패로 본다.
class ApiFeaturedVideoUploader implements FeaturedVideoUploader {
  ApiFeaturedVideoUploader({
    required api.UploadsApi uploads,
    required http.Client httpClient,
    ConnectivityMonitor? connectivity,
    ResumableUploader? engine,
  }) : _uploads = uploads,
       _engine =
           engine ??
           ResumableUploader(
             client: httpClient,
             // 화면을 나가면 취소하므로 앱을 껐다 켠 뒤 이을 기록은 필요 없다.
             store: MemoryUploadRecordStore(),
             connectivity: connectivity ?? PlusConnectivityMonitor(),
             reissue: (_) async => null,
           );

  /// 서버 `PORTFOLIO_BUCKET`과 같다.
  static const bucket = 'portfolio';

  final api.UploadsApi _uploads;
  final ResumableUploader _engine;
  String? _activeKey;
  bool _cancelled = false;

  @override
  Future<String> upload({
    required String filePath,
    required int sizeBytes,
    void Function(double)? onProgress,
  }) async {
    if (sizeBytes > MediaLimits.maxVideoBytes) {
      throw const MediaTooLargeException();
    }
    _cancelled = false;

    final api.FeaturedVideoUploadModel? issued;
    try {
      issued = await _uploads.createFeaturedVideoUpload(
        api.CreateFeaturedVideoUploadDto(
          contentType:
              api.CreateFeaturedVideoUploadDtoContentTypeEnum.videoSlashMp4,
          sizeBytes: sizeBytes,
        ),
      );
    } catch (error) {
      throw FeaturedVideoUploadException(
        isRateLimited: ApiError.from(error).isRateLimited,
      );
    }
    if (issued == null) throw const FeaturedVideoUploadException();
    if (_cancelled) throw const FeaturedVideoUploadCancelledException();

    final key = issued.path;
    _activeKey = key;
    try {
      await for (final p in _engine.upload(
        ResumableTarget(
          key: key,
          bucket: bucket,
          path: issued.path,
          endpoint: issued.endpoint,
          token: issued.token,
          contentType: 'video/mp4',
        ),
        filePath,
      )) {
        if (p.totalBytes > 0) onProgress?.call(p.sentBytes / p.totalBytes);
        switch (p.state) {
          case ResumableState.done:
            return issued.path;
          case ResumableState.failed:
            throw const FeaturedVideoUploadException();
          case ResumableState.running || ResumableState.paused:
            break;
        }
      }
      // 알림 없이 닫혔다: 멈췄다.
      throw _cancelled
          ? const FeaturedVideoUploadCancelledException()
          : const FeaturedVideoUploadException();
    } finally {
      if (_activeKey == key) _activeKey = null;
    }
  }

  @override
  Future<void> cancel() async {
    _cancelled = true;
    final key = _activeKey;
    if (key != null) await _engine.cancel(key);
  }
}

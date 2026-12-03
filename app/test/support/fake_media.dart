import 'dart:async';
import 'dart:typed_data';

import 'package:cora/core/media/media_picker.dart';
import 'package:cora/core/media/media_preparer.dart';
import 'package:cora/core/media/video_uploader.dart';

/// 손으로 쓴 가짜 사진·영상 고르기. [next]를 돌려주고, null이면 고르지 않고 닫은 것이다.
class FakeMediaPicker implements MediaPicker {
  FakeMediaPicker({this.next});

  PickedMedia? next;
  int pickCalls = 0;
  bool? lastAllowVideo;
  int? lastMaxPhotoSide;
  int? lastPhotoQuality;

  @override
  Future<PickedMedia?> pickFromGallery({
    required bool allowVideo,
    int? maxPhotoSide,
    int? photoQuality,
  }) async {
    pickCalls++;
    lastAllowVideo = allowVideo;
    lastMaxPhotoSide = maxPhotoSide;
    lastPhotoQuality = photoQuality;
    return next;
  }
}

/// 손으로 쓴 가짜 파일 읽기. 경로와 상관없이 [bytes]를 돌려준다.
class FakePickedFileReader implements PickedFileReader {
  FakePickedFileReader(this.bytes);

  Uint8List bytes;
  final reads = <String>[];

  @override
  Future<Uint8List> readBytes(String path) async {
    reads.add(path);
    return bytes;
  }
}

/// 손으로 쓴 가짜 영상 준비. 정해 둔 결과(또는 예외)를 돌려준다.
class FakeMediaPreparer implements MediaPreparer {
  FakeMediaPreparer({PreparedVideo? result})
    : result =
          result ??
          PreparedVideo(
            filePath: '/tmp/encoded.mp4',
            sizeBytes: 8 * 1024 * 1024,
            durationSec: 30,
            posterJpeg: Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0]),
          );

  PreparedVideo result;

  /// 설정하면 [prepareVideo]가 이 예외를 던진다.
  Object? error;

  /// 설정하면 [prepareVideo]가 이 Completer가 끝날 때까지 기다린다(준비 중 상태 확인용).
  Completer<void>? hold;

  final prepared = <PickedMedia>[];
  int cancelCalls = 0;
  final discarded = <PreparedVideo>[];

  @override
  Future<PreparedVideo> prepareVideo(PickedMedia media) async {
    prepared.add(media);
    final wait = hold;
    if (wait != null) await wait.future;
    final failure = error;
    if (failure != null) throw failure;
    return result;
  }

  @override
  Future<void> cancel() async => cancelCalls++;

  @override
  Future<void> discard(PreparedVideo video) async => discarded.add(video);
}

/// 손으로 쓴 가짜 영상 올리기. 진행을 [progress]대로 알리고 [path]를 돌려준다.
class FakeFeaturedVideoUploader implements FeaturedVideoUploader {
  FakeFeaturedVideoUploader({this.log});

  /// 올리기에 성공하면 돌려줄 저장 위치.
  String path = 'featured-videos/user-1/v.mp4';

  /// 올리는 동안 차례로 알릴 진행(0~1).
  List<double> progress = const [0.4, 1.0];

  /// 설정하면 [upload]가 이 예외를 던진다.
  Object? error;

  /// 설정하면 진행을 알린 뒤 [upload]가 이 Completer가 끝날 때까지 기다린다. [cancel]이 불리면 취소 예외로 끝난다.
  Completer<void>? hold;

  /// 사진 올리기와 영상 올리기의 차례를 함께 적는 목록(`FakePhotoUploader.log`와 같은 것을 준다).
  final List<String>? log;

  int uploadCalls = 0;
  int cancelCalls = 0;
  String? lastFilePath;
  int? lastSizeBytes;
  final _cancelled = Completer<void>();

  @override
  Future<String> upload({
    required String filePath,
    required int sizeBytes,
    void Function(double)? onProgress,
  }) async {
    uploadCalls++;
    log?.add('video');
    lastFilePath = filePath;
    lastSizeBytes = sizeBytes;
    for (final p in progress) {
      onProgress?.call(p);
    }
    final wait = hold;
    if (wait != null) {
      await Future.any([wait.future, _cancelled.future]);
      if (_cancelled.isCompleted) {
        throw const FeaturedVideoUploadCancelledException();
      }
    }
    final failure = error;
    if (failure != null) throw failure;
    return path;
  }

  @override
  Future<void> cancel() async {
    cancelCalls++;
    if (!_cancelled.isCompleted) _cancelled.complete();
  }
}

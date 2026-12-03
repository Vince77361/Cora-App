import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'media_picker.dart';

/// 대표 게시물 영상의 한도와 올리기 전 처리 값. 서버 `video-rules.ts`와 설계의 값이다.
abstract final class MediaLimits {
  /// 영상 길이 한도(초).
  static const maxVideoSeconds = 60;

  /// 영상 크기 한도(바이트, 100MB).
  static const maxVideoBytes = 100 * 1024 * 1024;

  /// 다시 인코딩한 영상의 긴 변 한도(픽셀).
  static const maxVideoSide = 1280;

  /// 첫 화면 그림(0초 프레임)의 JPEG 품질.
  static const posterQuality = 80;
}

/// 올리기 전에 다시 인코딩하고 첫 화면 그림을 뽑은 영상.
class PreparedVideo {
  const PreparedVideo({
    required this.filePath,
    required this.sizeBytes,
    required this.durationSec,
    required this.posterJpeg,
  });

  /// 다시 인코딩한 MP4(H.264/AAC)의 기기 안 경로.
  final String filePath;
  final int sizeBytes;

  /// 1~60. 서버가 정수 초로 받는다.
  final int durationSec;

  /// 0초 프레임의 JPEG(품질 80).
  final Uint8List posterJpeg;
}

/// 원본이 60초를 넘는다. 인코딩 전에 막는다.
class MediaTooLongException implements Exception {
  const MediaTooLongException();

  @override
  String toString() => 'MediaTooLongException';
}

/// 다시 인코딩한 결과가 100MB를 넘는다.
class MediaTooLargeException implements Exception {
  const MediaTooLargeException();

  @override
  String toString() => 'MediaTooLargeException';
}

/// 영상을 읽거나 인코딩하지 못했다(지원하지 않는 형식, 파일 없음 등). 원인 문구는 담지 않는다(경로가 들어 있을 수 있다).
class MediaPrepareException implements Exception {
  const MediaPrepareException();

  @override
  String toString() => 'MediaPrepareException';
}

/// 준비 중에 [MediaPreparer.cancel]로 멈췄다.
class MediaPrepareCancelledException implements Exception {
  const MediaPrepareCancelledException();

  @override
  String toString() => 'MediaPrepareCancelledException';
}

/// 고른 영상을 올리기 좋게 줄이는 포트. 구현은 플랫폼 내장 인코더만 쓴다(ffmpeg 없음).
abstract class MediaPreparer {
  /// 긴 변을 1280 이하로 줄여 H.264/AAC MP4로 다시 인코딩하고 첫 화면 그림을 만든다. 원본이 60초를 넘으면 인코딩 전에
  /// [MediaTooLongException], 결과가 100MB를 넘으면 [MediaTooLargeException], 그 밖의 실패는 [MediaPrepareException],
  /// [cancel]로 멈추면 [MediaPrepareCancelledException].
  Future<PreparedVideo> prepareVideo(PickedMedia media);

  /// 인코딩 중이면 멈춘다. 아니면 아무 일도 없다.
  Future<void> cancel();

  /// 올리기를 마쳤거나 쓰지 않게 된 [video]의 임시 파일을 지운다.
  Future<void> discard(PreparedVideo video);
}

/// 기본값은 일부러 던진다. main.dart가 실제 구현으로, 테스트가 가짜로 바꿔 끼운다.
final mediaPreparerProvider = Provider<MediaPreparer>(
  (ref) => throw UnimplementedError('mediaPreparerProvider must be overridden'),
);

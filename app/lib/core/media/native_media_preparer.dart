import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:light_compressor_v2/light_compressor_v2.dart';

import 'media_picker.dart';
import 'media_preparer.dart';

/// 영상 파일 한 개의 정보. 너비·높이는 저장된 그대로(회전을 적용하기 전)다.
class VideoInfo {
  const VideoInfo({this.width, this.height, this.duration, this.bitrate});

  final int? width;
  final int? height;
  final Duration? duration;

  /// 초당 비트 수.
  final int? bitrate;
}

/// 인코딩이 끝난 파일.
class EncodedVideo {
  const EncodedVideo({required this.path, required this.sizeBytes});

  final String path;
  final int sizeBytes;
}

/// 플랫폼 내장 영상 도구(길이·크기 읽기, 인코딩, 첫 화면 그림)를 감싼 포트. [NativeMediaPreparer]의 규칙(60초·1280·100MB)을
/// 기기 없이 시험하려고 나눴다. 실패는 [MediaPrepareException], 멈춤은 [MediaPrepareCancelledException]으로 던진다.
abstract class VideoToolkit {
  Future<VideoInfo> info(String path);

  /// [width]×[height](저장된 방향 기준)로 [bitrateMbps]에 맞춰 H.264/AAC MP4로 다시 인코딩한다.
  Future<EncodedVideo> encode({
    required String path,
    required int width,
    required int height,
    required double bitrateMbps,
  });

  /// 0초 프레임을 JPEG 바이트로.
  Future<Uint8List> poster(String path, {required int quality});

  Future<void> cancel();

  /// 임시 파일을 지운다(없거나 지우지 못해도 조용히).
  Future<void> delete(String path);
}

/// [VideoToolkit]으로 영상을 올리기 좋게 줄인다: 길이 확인 → 긴 변 1280 이하·3Mbps 이하로 다시 인코딩 → 결과 확인 → 0초 프레임.
class NativeMediaPreparer implements MediaPreparer {
  NativeMediaPreparer(this._toolkit);

  final VideoToolkit _toolkit;

  /// 인코딩 목표 비트레이트의 위쪽 한도(Mbps). 1280 이하 화면에서 눈에 띄게 깨지지 않으면서 60초가 약 25MB라 100MB 한도에
  /// 넉넉하다. 프리셋(원본 비트레이트의 30%)은 4K 고비트레이트 원본에서 한도를 넘을 수 있어 쓰지 않는다.
  static const maxBitrateMbps = 3.0;

  /// 원본이 이보다 낮으면 그 비트레이트를 지킨다(낮은 원본을 부풀리지 않는다). 아래쪽 한도(Mbps).
  static const minBitrateMbps = 0.5;

  @override
  Future<PreparedVideo> prepareVideo(PickedMedia media) async {
    final source = await _toolkit.info(media.path);
    final width = source.width;
    final height = source.height;
    final duration = media.duration ?? source.duration;
    if (width == null || height == null || duration == null) {
      throw const MediaPrepareException();
    }
    // 서버는 정수 초 1~60만 받는다. 60초를 조금이라도 넘으면 인코딩하기 전에 막는다.
    if (duration > const Duration(seconds: MediaLimits.maxVideoSeconds)) {
      throw const MediaTooLongException();
    }

    final size = fitLongSide(width, height);
    final sourceMbps = (source.bitrate ?? 0) / 1000000;
    final bitrate = sourceMbps <= 0
        ? maxBitrateMbps
        : sourceMbps.clamp(minBitrateMbps, maxBitrateMbps).toDouble();
    final encoded = await _toolkit.encode(
      path: media.path,
      width: size.$1,
      height: size.$2,
      bitrateMbps: bitrate,
    );

    try {
      // 인코더가 크기를 맞추며 어긋났거나 결과가 클 때를 마지막으로 확인한다.
      final result = await _toolkit.info(encoded.path);
      final longSide = math.max(result.width ?? 0, result.height ?? 0);
      if (longSide == 0 || longSide > MediaLimits.maxVideoSide) {
        throw const MediaPrepareException();
      }
      if (encoded.sizeBytes > MediaLimits.maxVideoBytes) {
        throw const MediaTooLargeException();
      }
      final seconds = ((result.duration ?? duration).inMilliseconds / 1000)
          .ceil()
          .clamp(1, MediaLimits.maxVideoSeconds);
      final poster = await _toolkit.poster(
        encoded.path,
        quality: MediaLimits.posterQuality,
      );
      return PreparedVideo(
        filePath: encoded.path,
        sizeBytes: encoded.sizeBytes,
        durationSec: seconds,
        posterJpeg: poster,
      );
    } catch (_) {
      await _toolkit.delete(encoded.path);
      rethrow;
    }
  }

  /// 긴 변이 [MediaLimits.maxVideoSide]를 넘으면 그 길이로 줄이고, 두 변 모두 짝수로 내린다(4:2:0 영상은 짝수여야 한다).
  /// 늘리지는 않는다. 저장된 방향 기준이라 세로로 찍은 영상도 같은 식이다.
  static (int, int) fitLongSide(int width, int height) {
    final longSide = math.max(width, height);
    final scale = longSide > MediaLimits.maxVideoSide
        ? MediaLimits.maxVideoSide / longSide
        : 1.0;
    int even(int v) => math.max(2, (v * scale).floor() ~/ 2 * 2);
    return (even(width), even(height));
  }

  @override
  Future<void> cancel() => _toolkit.cancel();

  @override
  Future<void> discard(PreparedVideo video) => _toolkit.delete(video.filePath);
}

/// `light_compressor_v2`(iOS AVFoundation, Android MediaCodec/MediaMuxer)로 만든 [VideoToolkit]. 시뮬레이터·기기에서만 돌아
/// 단위 시험 대상이 아니다(규칙은 [NativeMediaPreparer]가 맡는다).
class LightCompressorToolkit implements VideoToolkit {
  LightCompressorToolkit({LightCompressor? compressor})
    : _compressor = compressor ?? LightCompressor();

  final LightCompressor _compressor;

  @override
  Future<VideoInfo> info(String path) async {
    try {
      final info = await _compressor.getMediaInfo(path);
      return VideoInfo(
        width: info.width,
        height: info.height,
        duration: info.duration,
        bitrate: info.bitrate,
      );
    } on LightCompressorException {
      throw const MediaPrepareException();
    }
  }

  @override
  Future<EncodedVideo> encode({
    required String path,
    required int width,
    required int height,
    required double bitrateMbps,
  }) async {
    final Result result;
    try {
      result = await _compressor.compressVideo(
        path: path,
        videoQuality: VideoQuality.medium,
        // 사진첩에 저장하지 않고 앱 임시 폴더에만 둔다.
        android: AndroidConfig(isSharedStorage: false),
        ios: IOSConfig(saveInGallery: false),
        video: Video(
          videoName: 'featured-${DateTime.now().microsecondsSinceEpoch}.mp4',
          videoWidth: width,
          videoHeight: height,
          videoBitrateInMbps: bitrateMbps,
        ),
        // 비트레이트가 낮은 원본도 건너뛰지 않고 같은 규격으로 다시 인코딩한다.
        isMinBitrateCheckEnabled: false,
        videoFormat: VideoFormat.h264,
        // 원본 오디오가 AAC가 아니어도 결과는 AAC다.
        audio: const AudioConfig(bitrate: 128000),
      );
    } on LightCompressorException {
      throw const MediaPrepareException();
    }
    return switch (result) {
      OnSuccess() => EncodedVideo(
        path: result.destinationPath,
        sizeBytes: result.compressedSize,
      ),
      OnCancelled() => throw const MediaPrepareCancelledException(),
      _ => throw const MediaPrepareException(),
    };
  }

  @override
  Future<Uint8List> poster(String path, {required int quality}) async {
    try {
      final imagePath = await _compressor.getVideoThumbnail(
        path,
        positionInMs: 0,
        quality: quality,
      );
      final file = File(imagePath);
      try {
        return await file.readAsBytes();
      } finally {
        await _deleteQuietly(file);
      }
    } on LightCompressorException {
      throw const MediaPrepareException();
    } on FileSystemException {
      throw const MediaPrepareException();
    }
  }

  @override
  Future<void> cancel() async {
    try {
      await _compressor.cancelCompression();
    } on LightCompressorException {
      // 이미 끝났다.
    }
  }

  @override
  Future<void> delete(String path) => _deleteQuietly(File(path));

  static Future<void> _deleteQuietly(File file) async {
    try {
      await file.delete();
    } on FileSystemException {
      // 없거나 이미 지워졌다. 임시 파일이라 OS가 치운다.
    }
  }
}

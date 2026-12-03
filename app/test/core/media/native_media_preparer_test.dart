import 'dart:typed_data';

import 'package:cora/core/media/media_picker.dart';
import 'package:cora/core/media/media_preparer.dart';
import 'package:cora/core/media/native_media_preparer.dart';
import 'package:flutter_test/flutter_test.dart';

/// 손으로 쓴 가짜 영상 도구. 부른 일을 [log]에 남기고, 테스트가 원본·결과 정보와 실패를 정한다.
class FakeVideoToolkit implements VideoToolkit {
  FakeVideoToolkit({
    this.source = const VideoInfo(
      width: 1920,
      height: 1080,
      duration: Duration(seconds: 30),
      bitrate: 17000000,
    ),
  });

  VideoInfo source;

  /// 인코딩 결과 파일의 정보. null이면 인코딩 요청에 맞춘 크기와 원본 길이로 만든다.
  VideoInfo? encodedInfo;
  int encodedBytes = 5 * 1024 * 1024;
  Object? encodeError;
  final log = <String>[];
  int? encodedWidth;
  int? encodedHeight;
  double? encodedBitrate;
  int? posterQuality;
  final deleted = <String>[];

  @override
  Future<VideoInfo> info(String path) async {
    log.add('info $path');
    if (path == 'encoded.mp4') {
      return encodedInfo ??
          VideoInfo(
            width: encodedWidth,
            height: encodedHeight,
            duration: source.duration,
          );
    }
    return source;
  }

  @override
  Future<EncodedVideo> encode({
    required String path,
    required int width,
    required int height,
    required double bitrateMbps,
  }) async {
    log.add('encode');
    encodedWidth = width;
    encodedHeight = height;
    encodedBitrate = bitrateMbps;
    final error = encodeError;
    if (error != null) throw error;
    return EncodedVideo(path: 'encoded.mp4', sizeBytes: encodedBytes);
  }

  @override
  Future<Uint8List> poster(String path, {required int quality}) async {
    log.add('poster $path');
    posterQuality = quality;
    return Uint8List.fromList([0xFF, 0xD8, 0xFF]);
  }

  @override
  Future<void> cancel() async => log.add('cancel');

  @override
  Future<void> delete(String path) async => deleted.add(path);
}

PickedMedia _video({Duration? duration}) => PickedMedia(
  path: 'picked.mov',
  kind: MediaKind.video,
  sizeBytes: 80 * 1024 * 1024,
  duration: duration,
);

void main() {
  test('scales a 4K landscape video to a long side of 1280', () async {
    final toolkit = FakeVideoToolkit(
      source: const VideoInfo(
        width: 3840,
        height: 2160,
        duration: Duration(seconds: 12),
        bitrate: 60000000,
      ),
    );

    final prepared = await NativeMediaPreparer(toolkit).prepareVideo(_video());

    expect((toolkit.encodedWidth, toolkit.encodedHeight), (1280, 720));
    expect(prepared.filePath, 'encoded.mp4');
    expect(prepared.durationSec, 12);
  });

  test('scales a portrait video stored sideways by its stored sides', () async {
    // 세로로 찍은 iPhone 영상은 1920x1080으로 저장되고 회전 정보만 다르다. 저장된 방향 그대로 줄인다.
    final toolkit = FakeVideoToolkit(
      source: const VideoInfo(
        width: 1920,
        height: 1080,
        duration: Duration(seconds: 5),
        bitrate: 9000000,
      ),
    );
    await NativeMediaPreparer(toolkit).prepareVideo(_video());
    expect((toolkit.encodedWidth, toolkit.encodedHeight), (1280, 720));

    final upright = FakeVideoToolkit(
      source: const VideoInfo(
        width: 1080,
        height: 1920,
        duration: Duration(seconds: 5),
        bitrate: 9000000,
      ),
    );
    await NativeMediaPreparer(upright).prepareVideo(_video());
    expect((upright.encodedWidth, upright.encodedHeight), (720, 1280));
  });

  test('keeps a small video at its size and makes both sides even', () async {
    final toolkit = FakeVideoToolkit(
      source: const VideoInfo(
        width: 641,
        height: 361,
        duration: Duration(seconds: 8),
        bitrate: 1000000,
      ),
    );

    await NativeMediaPreparer(toolkit).prepareVideo(_video());

    expect((toolkit.encodedWidth, toolkit.encodedHeight), (640, 360));
  });

  test('never makes a side odd or zero while scaling', () {
    for (final (w, h) in [(1281, 721), (4001, 3001), (1, 5000), (2, 2)]) {
      final (a, b) = NativeMediaPreparer.fitLongSide(w, h);
      expect(a.isEven && b.isEven, isTrue, reason: '$w x $h -> $a x $b');
      expect(a >= 2 && b >= 2, isTrue);
      expect(a <= 1280 && b <= 1280, isTrue);
    }
  });

  test(
    'caps the bitrate at 3 Mbps and follows a lower source bitrate',
    () async {
      final high = FakeVideoToolkit();
      await NativeMediaPreparer(high).prepareVideo(_video());
      expect(high.encodedBitrate, 3.0);

      final low = FakeVideoToolkit(
        source: const VideoInfo(
          width: 640,
          height: 360,
          duration: Duration(seconds: 8),
          bitrate: 1200000,
        ),
      );
      await NativeMediaPreparer(low).prepareVideo(_video());
      expect(low.encodedBitrate, 1.2);

      final unknown = FakeVideoToolkit(
        source: const VideoInfo(
          width: 640,
          height: 360,
          duration: Duration(seconds: 8),
        ),
      );
      await NativeMediaPreparer(unknown).prepareVideo(_video());
      expect(unknown.encodedBitrate, 3.0);
    },
  );

  test('blocks a video longer than 60 seconds before encoding', () async {
    final toolkit = FakeVideoToolkit(
      source: const VideoInfo(
        width: 1920,
        height: 1080,
        duration: Duration(seconds: 60, milliseconds: 1),
        bitrate: 9000000,
      ),
    );

    await expectLater(
      NativeMediaPreparer(toolkit).prepareVideo(_video()),
      throwsA(isA<MediaTooLongException>()),
    );
    expect(toolkit.log, ['info picked.mov']);
  });

  test('blocks by the picked duration when the picker knows it', () async {
    final toolkit = FakeVideoToolkit();

    await expectLater(
      NativeMediaPreparer(
        toolkit,
      ).prepareVideo(_video(duration: const Duration(seconds: 61))),
      throwsA(isA<MediaTooLongException>()),
    );
    expect(toolkit.log.contains('encode'), isFalse);
  });

  test(
    'accepts exactly 60 seconds and rounds a fraction up to whole seconds',
    () async {
      final exact = FakeVideoToolkit(
        source: const VideoInfo(
          width: 1280,
          height: 720,
          duration: Duration(seconds: 60),
          bitrate: 4000000,
        ),
      );
      final a = await NativeMediaPreparer(exact).prepareVideo(_video());
      expect(a.durationSec, 60);

      final short = FakeVideoToolkit(
        source: const VideoInfo(
          width: 1280,
          height: 720,
          duration: Duration(milliseconds: 400),
          bitrate: 4000000,
        ),
      );
      final b = await NativeMediaPreparer(short).prepareVideo(_video());
      expect(b.durationSec, 1);
    },
  );

  test(
    'throws the size error and removes the file when the result is over 100MB',
    () async {
      final toolkit = FakeVideoToolkit()
        ..encodedBytes = MediaLimits.maxVideoBytes + 1;

      await expectLater(
        NativeMediaPreparer(toolkit).prepareVideo(_video()),
        throwsA(isA<MediaTooLargeException>()),
      );
      expect(toolkit.deleted, ['encoded.mp4']);
    },
  );

  test('accepts a result of exactly 100MB', () async {
    final toolkit = FakeVideoToolkit()
      ..encodedBytes = MediaLimits.maxVideoBytes;

    final prepared = await NativeMediaPreparer(toolkit).prepareVideo(_video());

    expect(prepared.sizeBytes, MediaLimits.maxVideoBytes);
  });

  test('fails when the encoder returns a side longer than 1280', () async {
    final toolkit = FakeVideoToolkit()
      ..encodedInfo = const VideoInfo(
        width: 1920,
        height: 1080,
        duration: Duration(seconds: 30),
      );

    await expectLater(
      NativeMediaPreparer(toolkit).prepareVideo(_video()),
      throwsA(isA<MediaPrepareException>()),
    );
    expect(toolkit.deleted, ['encoded.mp4']);
  });

  test('takes the poster from the first frame at quality 80', () async {
    final toolkit = FakeVideoToolkit();

    final prepared = await NativeMediaPreparer(toolkit).prepareVideo(_video());

    expect(toolkit.posterQuality, 80);
    expect(toolkit.log.last, 'poster encoded.mp4');
    expect(prepared.posterJpeg, [0xFF, 0xD8, 0xFF]);
  });

  test('fails when the source size or length cannot be read', () async {
    final toolkit = FakeVideoToolkit(source: const VideoInfo());

    await expectLater(
      NativeMediaPreparer(toolkit).prepareVideo(_video()),
      throwsA(isA<MediaPrepareException>()),
    );
  });

  test('passes an encoder failure and cancellation through', () async {
    final failing = FakeVideoToolkit()
      ..encodeError = const MediaPrepareException();
    await expectLater(
      NativeMediaPreparer(failing).prepareVideo(_video()),
      throwsA(isA<MediaPrepareException>()),
    );

    final cancelled = FakeVideoToolkit()
      ..encodeError = const MediaPrepareCancelledException();
    await expectLater(
      NativeMediaPreparer(cancelled).prepareVideo(_video()),
      throwsA(isA<MediaPrepareCancelledException>()),
    );
  });

  test('cancels the encoder and discards the temporary file', () async {
    final toolkit = FakeVideoToolkit();
    final preparer = NativeMediaPreparer(toolkit);
    final prepared = await preparer.prepareVideo(_video());

    await preparer.cancel();
    await preparer.discard(prepared);

    expect(toolkit.log.last, 'cancel');
    expect(toolkit.deleted, ['encoded.mp4']);
  });
}

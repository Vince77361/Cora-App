import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

enum MediaKind { video, photo }

/// 사진첩에서 고른 사진 또는 영상 한 개. 영상은 크기가 커서 바이트가 아니라 기기 안의 파일 경로로 다룬다.
class PickedMedia {
  const PickedMedia({
    required this.path,
    required this.kind,
    required this.sizeBytes,
    this.duration,
  });

  final String path;
  final MediaKind kind;
  final int sizeBytes;

  /// 고르는 쪽이 길이를 알 때만. `image_picker`는 알려 주지 않으므로 실제 길이는 영상 준비([MediaPreparer])가 읽고 막는다.
  final Duration? duration;

  // 같은 파일을 가리키면 같은 값이다(한 줄 설명 화면의 상태를 이 값으로 구분한다).
  @override
  bool operator ==(Object other) =>
      other is PickedMedia &&
      other.path == path &&
      other.kind == kind &&
      other.sizeBytes == sizeBytes &&
      other.duration == duration;

  @override
  int get hashCode => Object.hash(path, kind, sizeBytes, duration);
}

/// 사진첩에서 사진 또는 영상을 한 개 고르는 포트. 화면이 `image_picker`를 직접 쓰지 않게 한다.
abstract class MediaPicker {
  /// 고르지 않고 닫으면 null. [allowVideo]가 false이면 사진만 고른다. 사진이면 긴 변이 [maxPhotoSide]를 넘을 때 그 길이로
  /// 줄이고 품질 [photoQuality](0~100)로 다시 담는다(서버 사진 한도 5MB를 넘지 않게). 영상은 줄이지 않는다.
  Future<PickedMedia?> pickFromGallery({
    required bool allowVideo,
    int? maxPhotoSide,
    int? photoQuality,
  });
}

/// 기본은 실제 사진첩이다. 테스트가 가짜로 바꿔 끼운다.
final mediaPickerProvider = Provider<MediaPicker>(
  (ref) => ImagePickerMediaPicker(),
);

/// 고른 사진 파일을 읽는 포트. 사진은 서버 한도가 5MB라 바이트로 올리므로 경로에서 읽어 와야 한다. 화면이 `dart:io`를 직접
/// 쓰지 않게 하고, 테스트가 파일 없이 바이트를 주게 한다.
abstract class PickedFileReader {
  Future<Uint8List> readBytes(String path);
}

class IoPickedFileReader implements PickedFileReader {
  const IoPickedFileReader();

  @override
  Future<Uint8List> readBytes(String path) => File(path).readAsBytes();
}

final pickedFileReaderProvider = Provider<PickedFileReader>(
  (ref) => const IoPickedFileReader(),
);

/// 파일 이름의 확장자로 사진 형식을 짐작한다(서버가 받는 `image/jpeg`·`image/png`·`image/heic` 중 하나).
String photoContentTypeForName(String name) {
  final lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

class ImagePickerMediaPicker implements MediaPicker {
  ImagePickerMediaPicker({ImagePicker? picker})
    : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  @override
  Future<PickedMedia?> pickFromGallery({
    required bool allowVideo,
    int? maxPhotoSide,
    int? photoQuality,
  }) async {
    final maxSide = maxPhotoSide?.toDouble();
    // 사진과 영상을 한 사진첩 화면에서 함께 고르게 `pickMedia`를 쓴다(`pickVideo`는 영상만 보여 준다). 길이 제한(maxDuration)은
    // 사진첩 선택에서 플랫폼이 지키지 않으므로 주지 않고, 길이는 영상 준비가 읽어 막는다.
    final file = allowVideo
        ? await _picker.pickMedia(
            maxWidth: maxSide,
            maxHeight: maxSide,
            imageQuality: photoQuality,
          )
        : await _picker.pickImage(
            source: ImageSource.gallery,
            maxWidth: maxSide,
            maxHeight: maxSide,
            imageQuality: photoQuality,
          );
    if (file == null) return null;
    return PickedMedia(
      path: file.path,
      kind: _isVideo(file) ? MediaKind.video : MediaKind.photo,
      sizeBytes: await file.length(),
    );
  }

  /// 기기가 알려 주는 형식이 없으면 파일 이름의 확장자로 짐작한다.
  static bool _isVideo(XFile file) {
    final mime = file.mimeType;
    if (mime != null && mime.isNotEmpty) return mime.startsWith('video/');
    final name = file.name.toLowerCase();
    return const [
      '.mp4',
      '.mov',
      '.m4v',
      '.3gp',
      '.webm',
      '.mkv',
    ].any(name.endsWith);
  }
}

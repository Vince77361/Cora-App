import 'dart:io';

import 'package:image_picker/image_picker.dart';
import 'package:video_player/video_player.dart';

import '../domain/draft_media_picker.dart';

/// `image_picker`로 영상과 사진을 고르고, 영상 길이는 `video_player`의 메타데이터로 읽는다.
class ImagePickerDraftMediaPicker implements DraftMediaPicker {
  ImagePickerDraftMediaPicker({ImagePicker? picker})
    : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  @override
  Future<PickedVideo?> pickVideo() async {
    final file = await _picker.pickVideo(source: ImageSource.gallery);
    if (file == null) return null;
    final size = await File(file.path).length();
    return PickedVideo(
      path: file.path,
      sizeBytes: size,
      duration: await _durationOf(file.path),
    );
  }

  @override
  Future<List<PickedDraftPhoto>> pickPhotos() async {
    // 한 장이 5MB를 넘지 않게 긴 변 2048, 품질 85로 줄여 받는다(서버 한도 5MB).
    final files = await _picker.pickMultiImage(
      maxWidth: 2048,
      maxHeight: 2048,
      imageQuality: 85,
    );
    return [
      for (final f in files)
        PickedDraftPhoto(path: f.path, sizeBytes: await File(f.path).length()),
    ];
  }

  /// 재생기를 잠깐 열어 길이를 읽고 닫는다. 읽지 못하면 null.
  static Future<Duration?> _durationOf(String path) async {
    final controller = VideoPlayerController.file(File(path));
    try {
      await controller.initialize();
      final d = controller.value.duration;
      return d == Duration.zero ? null : d;
    } catch (_) {
      return null;
    } finally {
      await controller.dispose();
    }
  }
}

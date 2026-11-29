// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 기기에서 고른 영상 하나. 길이는 재생기 메타데이터로 읽는다.
class PickedVideo {
  const PickedVideo({
    required this.path,
    required this.sizeBytes,
    required this.duration,
  });

  final String path;
  final int sizeBytes;

  /// 읽지 못하면 null.
  final Duration? duration;
}

/// 기기에서 고른 사진 하나.
class PickedDraftPhoto {
  const PickedDraftPhoto({required this.path, required this.sizeBytes});

  final String path;
  final int sizeBytes;
}

/// 영상과 사진을 기기에서 고르는 포트. 화면이 `image_picker`와 `video_player`를 직접 쓰지 않게 한다.
abstract class DraftMediaPicker {
  /// 고르지 않고 닫으면 null.
  Future<PickedVideo?> pickVideo();

  /// 여러 장을 고른다. 고르지 않고 닫으면 빈 목록이다. 장 수는 거르지 않는다(10장 한도는 화면이 안내한다).
  Future<List<PickedDraftPhoto>> pickPhotos();
}

/// 기본값은 일부러 던진다. main.dart가 실제 구현으로, 테스트가 가짜로 바꿔 끼운다.
final draftMediaPickerProvider = Provider<DraftMediaPicker>(
  (ref) =>
      throw UnimplementedError('draftMediaPickerProvider must be overridden'),
);

/// 파일 이름의 확장자로 올릴 수 있는 영상 형식을 안다. 허용 밖이면 null.
String? videoContentTypeOfName(String name) {
  final lower = name.toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return null;
}

/// 파일 이름의 확장자로 올릴 수 있는 사진 형식을 안다. 허용 밖이면 null.
String? photoContentTypeOfName(String name) {
  final lower = name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return null;
}

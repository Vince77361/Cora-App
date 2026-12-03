import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/media/media_picker.dart';
import '../../../../core/media/media_preparer.dart';
import '../../../../core/media/video_uploader.dart';
import '../../../../core/network/photo_uploader.dart';
import '../../domain/featured_post.dart';
import '../featured_posts_text.dart';

/// 사진첩에서 올리기 화면의 상태. 사진은 [photoBytes]가, 영상은 준비를 마친 [video]가 있어야 [ready]다.
class FeaturedPostComposeState {
  const FeaturedPostComposeState({
    required this.media,
    this.photoBytes,
    this.video,
    this.uploading = false,
    this.progress = 0,
    this.error,
  });

  final PickedMedia media;

  /// 사진: 고른 파일에서 읽은 바이트(미리 보기와 올리기에 쓴다).
  final Uint8List? photoBytes;

  /// 영상: 다시 인코딩을 마친 결과(첫 화면 그림이 미리 보기다).
  final PreparedVideo? video;

  /// 올리는 중(영상은 첫 화면 그림을 올린 뒤 영상을 올린다). 이 동안 한 줄 설명과 버튼은 잠긴다.
  final bool uploading;

  /// 영상 올리기 진행(0~1). 첫 화면 그림을 올리는 동안은 0이다.
  final double progress;

  /// 올리기 실패 안내(다시 누르면 지워진다).
  final String? error;

  bool get isVideo => media.kind == MediaKind.video;

  bool get ready => isVideo ? video != null : photoBytes != null;

  /// `올리는 중이에요 {n}%`의 n.
  int get percent => (progress * 100).floor().clamp(0, 100);

  FeaturedPostComposeState copyWith({
    bool? uploading,
    double? progress,
    String? error,
    bool clearError = false,
  }) => FeaturedPostComposeState(
    media: media,
    photoBytes: photoBytes,
    video: video,
    uploading: uploading ?? this.uploading,
    progress: progress ?? this.progress,
    error: clearError ? null : (error ?? this.error),
  );
}

/// 고른 사진·영상 하나로 한 줄 설명 화면을 돌린다. 영상은 화면이 열리자마자 준비(다시 인코딩·첫 화면 그림)를 시작해 사용자가
/// 한 줄 설명을 쓰는 동안 끝나게 한다. 준비 실패는 [AsyncError]로 남는다(`MediaTooLongException` 등, 화면이 문구로 바꾼다).
/// 자동 재시도는 끈다. 화면을 나가면 묻지 않고 준비·올리기를 멈춘다.
final featuredPostComposeViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<
      FeaturedPostComposeViewModel,
      FeaturedPostComposeState,
      PickedMedia
    >(FeaturedPostComposeViewModel.new, retry: (_, _) => null);

class FeaturedPostComposeViewModel
    extends AsyncNotifier<FeaturedPostComposeState> {
  FeaturedPostComposeViewModel(this.media);

  final PickedMedia media;

  // 다시 눌렀을 때 이미 끝낸 단계를 되풀이하지 않게 첫 화면 그림이 올라간 경로를 기억한다(실패한 뒤 재시도).
  String? _posterPath;
  PreparedVideo? _video;
  bool _preparing = false;
  bool _uploading = false;

  @override
  Future<FeaturedPostComposeState> build() async {
    if (media.kind == MediaKind.photo) {
      final bytes = await ref
          .read(pickedFileReaderProvider)
          .readBytes(media.path);
      return FeaturedPostComposeState(media: media, photoBytes: bytes);
    }

    // onDispose 안에서는 ref를 쓸 수 없어 미리 잡아 둔다.
    final preparer = ref.read(mediaPreparerProvider);
    final uploader = ref.read(featuredVideoUploaderProvider);
    ref.onDispose(() {
      // 나갈 때는 묻지 않고 멈춘다. 이미 끝난 것은 건드리지 않는다.
      if (_preparing) preparer.cancel();
      if (_uploading) uploader.cancel();
      final video = _video;
      if (video != null) preparer.discard(video);
    });

    // 길이를 아는 고르기는 인코딩을 시작하기 전에 막는다(준비도 길이를 읽어 같은 이유로 막는다).
    final known = media.duration;
    if (known != null &&
        known > const Duration(seconds: MediaLimits.maxVideoSeconds)) {
      throw const MediaTooLongException();
    }

    _preparing = true;
    final PreparedVideo video;
    try {
      video = await preparer.prepareVideo(media);
    } finally {
      _preparing = false;
    }
    // 준비하는 사이 화면을 나갔다: 임시 파일을 바로 지운다.
    if (!ref.mounted) {
      await preparer.discard(video);
      throw const MediaPrepareCancelledException();
    }
    _video = video;
    return FeaturedPostComposeState(media: media, video: video);
  }

  /// 올려서 저장 전 초안으로 만든다. 사진은 사진을 올리고, 영상은 첫 화면 그림 → 영상 순서로 올린다. 실패하면 [FeaturedPostComposeState.error]에
  /// 안내를 남기고 null이다(화면을 나가서 멈춘 경우도 null).
  Future<FeaturedPost?> submit(String caption) async {
    final current = state.value;
    if (current == null || current.uploading || !current.ready) return null;
    final text = caption.trim();
    final photos = ref.read(photoUploaderProvider);
    final FeaturedVideoUploader? uploader = current.isVideo
        ? ref.read(featuredVideoUploaderProvider)
        : null;

    _uploading = true;
    state = AsyncData(
      current.copyWith(uploading: true, progress: 0, clearError: true),
    );
    try {
      final post = current.isVideo
          ? await _uploadVideo(current, text, photos, uploader!)
          : await _uploadPhoto(current, text, photos);
      _uploading = false;
      if (ref.mounted) {
        state = AsyncData(
          state.requireValue.copyWith(uploading: false, progress: 1),
        );
      }
      return post;
    } on FeaturedVideoUploadCancelledException {
      return null;
    } catch (error) {
      _uploading = false;
      if (!ref.mounted) return null;
      state = AsyncData(
        state.requireValue.copyWith(
          uploading: false,
          error: _message(error, isVideo: current.isVideo),
        ),
      );
      return null;
    }
  }

  Future<FeaturedPost> _uploadPhoto(
    FeaturedPostComposeState current,
    String caption,
    PhotoUploader photos,
  ) async {
    final bytes = current.photoBytes!;
    final path = await photos.upload(
      purpose: PhotoPurpose.featuredPost,
      bytes: bytes,
      contentType: photoContentTypeForName(media.path),
    );
    return FeaturedPost(
      source: FeaturedPostSource.gallery,
      kind: FeaturedPostKind.photo,
      photoUrl: null,
      caption: caption,
      mediaPath: path,
      previewBytes: bytes,
    );
  }

  Future<FeaturedPost> _uploadVideo(
    FeaturedPostComposeState current,
    String caption,
    PhotoUploader photos,
    FeaturedVideoUploader uploader,
  ) async {
    final video = current.video!;
    final posterPath = _posterPath ??= await photos.upload(
      purpose: PhotoPurpose.featuredPost,
      bytes: video.posterJpeg,
      contentType: 'image/jpeg',
    );
    // 첫 화면 그림을 올리는 사이 화면을 나갔다: 영상은 올리지 않는다.
    if (!ref.mounted) throw const FeaturedVideoUploadCancelledException();
    final videoPath = await uploader.upload(
      filePath: video.filePath,
      sizeBytes: video.sizeBytes,
      onProgress: (p) {
        final latest = state.value;
        if (ref.mounted && latest != null) {
          state = AsyncData(latest.copyWith(progress: p));
        }
      },
    );
    return FeaturedPost(
      source: FeaturedPostSource.gallery,
      kind: FeaturedPostKind.video,
      photoUrl: null,
      caption: caption,
      thumbnailPath: posterPath,
      videoPath: videoPath,
      durationSec: video.durationSec,
      previewBytes: video.posterJpeg,
    );
  }

  /// 올리기 실패를 화면 문구로. 영상 게시물은 첫 화면 그림 올리기도 영상 문구로 안내한다.
  static String _message(Object error, {required bool isVideo}) {
    if (isVideo) {
      return switch (error) {
        MediaTooLargeException() => FeaturedPostsText.videoTooLarge,
        FeaturedVideoUploadException(isRateLimited: true) ||
        PhotoUploadException(
          isRateLimited: true,
        ) => FeaturedPostsText.videoRateLimited,
        _ => FeaturedPostsText.videoUploadFailed,
      };
    }
    return switch (error) {
      PhotoTooLargeException() => FeaturedPostsText.photoTooLarge,
      PhotoUploadException(isRateLimited: true) =>
        FeaturedPostsText.rateLimited,
      _ => FeaturedPostsText.uploadFailed,
    };
  }

  /// 준비 실패([AsyncError]의 오류)를 화면 문구로.
  static String prepareMessage(Object error) => switch (error) {
    MediaTooLongException() => FeaturedPostsText.videoTooLong,
    MediaTooLargeException() => FeaturedPostsText.videoTooLarge,
    _ => FeaturedPostsText.videoUploadFailed,
  };
}

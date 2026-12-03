import 'dart:async';
import 'dart:typed_data';

import 'package:cora/core/media/media_picker.dart';
import 'package:cora/core/media/media_preparer.dart';
import 'package:cora/core/media/video_uploader.dart';
import 'package:cora/core/network/photo_uploader.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/presentation/viewmodels/featured_post_compose_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_media.dart';
import '../../support/fake_photos.dart';

const _video = PickedMedia(
  path: '/tmp/picked.mov',
  kind: MediaKind.video,
  sizeBytes: 80 * 1024 * 1024,
);

const _photo = PickedMedia(
  path: '/tmp/picked.png',
  kind: MediaKind.photo,
  sizeBytes: 4,
);

class _Setup {
  _Setup({PreparedVideo? prepared}) {
    photos.log = log;
    preparer = FakeMediaPreparer(result: prepared);
    videos = FakeFeaturedVideoUploader(log: log);
    container = ProviderContainer(
      overrides: [
        mediaPreparerProvider.overrideWithValue(preparer),
        featuredVideoUploaderProvider.overrideWithValue(videos),
        photoUploaderProvider.overrideWithValue(photos),
        pickedFileReaderProvider.overrideWithValue(reader),
      ],
    );
  }

  /// 사진 올리기와 영상 올리기가 불린 차례.
  final log = <String>[];
  final photos = FakePhotoUploader()..path = 'featured-posts/user-1/poster.jpg';
  final reader = FakePickedFileReader(Uint8List.fromList([1, 2, 3, 4]));
  late final FakeMediaPreparer preparer;
  late final FakeFeaturedVideoUploader videos;
  late final ProviderContainer container;

  /// 화면이 붙들고 있는 것처럼 살려 두고 준비가 끝나기를 기다린다.
  Future<FeaturedPostComposeViewModel> open(PickedMedia media) async {
    final provider = featuredPostComposeViewModelProvider(media);
    container.listen(provider, (_, _) {});
    await container
        .read(provider.future)
        .catchError((_) => const FeaturedPostComposeState(media: _photo));
    return container.read(provider.notifier);
  }

  AsyncValue<FeaturedPostComposeState> stateOf(PickedMedia media) =>
      container.read(featuredPostComposeViewModelProvider(media));
}

void main() {
  test(
    'compose view model uploads the poster, then the video, then adds the post',
    () async {
      final s = _Setup();
      addTearDown(s.container.dispose);
      final vm = await s.open(_video);

      final post = await vm.submit('출근 전 30초');

      expect(s.log, ['poster', 'video']);
      expect(s.photos.lastPurpose, PhotoPurpose.featuredPost);
      expect(s.photos.lastContentType, 'image/jpeg');
      expect(s.photos.lastBytes, [0xFF, 0xD8, 0xFF, 0xE0]);
      expect(s.videos.lastFilePath, '/tmp/encoded.mp4');
      expect(s.videos.lastSizeBytes, 8 * 1024 * 1024);
      expect(post, isNotNull);
      expect(post!.source, FeaturedPostSource.gallery);
      expect(post.kind, FeaturedPostKind.video);
      expect(post.caption, '출근 전 30초');
      expect(post.thumbnailPath, 'featured-posts/user-1/poster.jpg');
      expect(post.videoPath, 'featured-videos/user-1/v.mp4');
      expect(post.durationSec, 30);
      expect(post.mediaPath, isNull);
      expect(post.previewBytes, [0xFF, 0xD8, 0xFF, 0xE0]);
      expect(post.photoUrl, isNull);
    },
  );

  test(
    'prepares the video right away and reports the state while preparing',
    () async {
      final s = _Setup();
      addTearDown(s.container.dispose);
      s.preparer.hold = Completer<void>();
      final provider = featuredPostComposeViewModelProvider(_video);
      s.container.listen(provider, (_, _) {});

      expect(s.container.read(provider).isLoading, isTrue);
      expect(s.preparer.prepared.single, _video);

      s.preparer.hold!.complete();
      final state = await s.container.read(provider.future);
      expect(state.video!.durationSec, 30);
      expect(state.ready, isTrue);
    },
  );

  test(
    'reports the upload progress as a whole percent and clears it afterwards',
    () async {
      final s = _Setup();
      addTearDown(s.container.dispose);
      s.videos.progress = [0.4];
      s.videos.hold = Completer<void>();
      final vm = await s.open(_video);

      final submitted = vm.submit('한 줄');
      await pumpEventQueue();
      final during = s.stateOf(_video).value!;
      expect(during.uploading, isTrue);
      expect(during.percent, 40);

      s.videos.hold!.complete();
      await submitted;
      expect(s.stateOf(_video).value!.uploading, isFalse);
    },
  );

  test('blocks a video longer than 60 seconds before encoding', () async {
    final s = _Setup();
    addTearDown(s.container.dispose);
    const long = PickedMedia(
      path: '/tmp/long.mov',
      kind: MediaKind.video,
      sizeBytes: 1,
      duration: Duration(seconds: 61),
    );

    await s.open(long);

    expect(s.preparer.prepared, isEmpty);
    expect(s.stateOf(long).error, isA<MediaTooLongException>());
  });

  test(
    'fails with the preparer error when the video cannot be prepared',
    () async {
      final s = _Setup();
      addTearDown(s.container.dispose);
      s.preparer.error = const MediaTooLargeException();

      await s.open(_video);

      expect(s.stateOf(_video).error, isA<MediaTooLargeException>());
      expect(s.videos.uploadCalls, 0);
    },
  );

  test(
    'keeps the poster path when the video upload fails and retries only the video',
    () async {
      final s = _Setup();
      addTearDown(s.container.dispose);
      s.videos.error = const FeaturedVideoUploadException();
      final vm = await s.open(_video);

      expect(await vm.submit('한 줄'), isNull);
      expect(s.stateOf(_video).value!.error, '올리지 못했어요. 다시 시도해 주세요.');
      expect(s.stateOf(_video).value!.uploading, isFalse);

      s.videos.error = null;
      final post = await vm.submit('한 줄');

      expect(post, isNotNull);
      expect(s.log, ['poster', 'video', 'video']);
    },
  );

  test(
    'shows the rate limit message when the video address is refused',
    () async {
      final s = _Setup();
      addTearDown(s.container.dispose);
      s.videos.error = const FeaturedVideoUploadException(isRateLimited: true);
      final vm = await s.open(_video);

      await vm.submit('한 줄');

      expect(
        s.stateOf(_video).value!.error,
        '영상을 너무 많이 올렸어요. 잠시 뒤에 다시 시도해 주세요.',
      );
    },
  );

  test('uploads a photo with its bytes and the type of its file', () async {
    final s = _Setup();
    addTearDown(s.container.dispose);
    final vm = await s.open(_photo);

    final post = await vm.submit('사진 한 줄');

    expect(s.reader.reads, ['/tmp/picked.png']);
    expect(s.photos.lastBytes, [1, 2, 3, 4]);
    expect(s.photos.lastContentType, 'image/png');
    expect(s.log, ['poster']);
    expect(post!.kind, FeaturedPostKind.photo);
    expect(post.mediaPath, 'featured-posts/user-1/poster.jpg');
    expect(post.videoPath, isNull);
    expect(post.durationSec, isNull);
    expect(s.preparer.prepared, isEmpty);
  });

  test(
    'cancels the upload and the encoder when leaving, without asking',
    () async {
      final s = _Setup();
      s.videos.hold = Completer<void>();
      final vm = await s.open(_video);

      final submitted = vm.submit('한 줄');
      await pumpEventQueue();
      s.container.dispose();
      final result = await submitted;

      expect(s.videos.cancelCalls, 1);
      expect(result, isNull);
      // 올리기가 끝난 뒤에 나가는 경우와 달리 임시 파일도 지운다.
      expect(s.preparer.discarded.single.filePath, '/tmp/encoded.mp4');
    },
  );

  test(
    'cancels the encoder when leaving while the video is still preparing',
    () async {
      final s = _Setup();
      s.preparer.hold = Completer<void>();
      final provider = featuredPostComposeViewModelProvider(_video);
      s.container.listen(provider, (_, _) {});
      await pumpEventQueue();

      s.container.dispose();

      expect(s.preparer.cancelCalls, 1);
      expect(s.videos.cancelCalls, 0);
    },
  );

  test('does not call cancel after the upload finished', () async {
    final s = _Setup();
    final vm = await s.open(_video);
    await vm.submit('한 줄');

    s.container.dispose();

    expect(s.videos.cancelCalls, 0);
    expect(s.preparer.cancelCalls, 0);
  });
}

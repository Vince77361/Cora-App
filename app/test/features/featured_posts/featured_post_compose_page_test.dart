import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cora/core/media/media_picker.dart';
import 'package:cora/core/media/media_preparer.dart';
import 'package:cora/core/media/video_uploader.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/network/photo_uploader.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/domain/featured_posts_repository.dart';
import 'package:cora/features/featured_posts/presentation/pages/featured_post_compose_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_media.dart';
import '../../support/fake_photos.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_featured_posts_repository.dart';

/// 1 x 1 PNG. 미리보기가 실제로 그려 볼 수 있는 가장 작은 그림.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

/// 대표 게시물 화면에서 `사진첩에서 올리기`를 눌러 한 줄 설명 화면까지 간다.
Future<void> _openCompose(
  WidgetTester tester,
  FakeFeaturedPostsRepository repo, {
  required FakeMediaPicker picker,
  required FakePhotoUploader uploader,
  FakePickedFileReader? reader,
  FakeMediaPreparer? preparer,
  FakeFeaturedVideoUploader? video,
  bool largeText = false,
}) async {
  await pumpCreatorApp(
    tester,
    smallPhoneLargeText: largeText,
    overrides: [
      featuredPostsRepositoryProvider.overrideWithValue(repo),
      mediaPickerProvider.overrideWithValue(picker),
      photoUploaderProvider.overrideWithValue(uploader),
      pickedFileReaderProvider.overrideWithValue(
        reader ?? FakePickedFileReader(_png),
      ),
      mediaPreparerProvider.overrideWithValue(preparer ?? FakeMediaPreparer()),
      featuredVideoUploaderProvider.overrideWithValue(
        video ?? FakeFeaturedVideoUploader(),
      ),
    ],
  );
  routerOf(tester).push(AppRoutes.creatorFeaturedPosts);
  await tester.pumpAndSettle();
  await tester.tap(find.text('사진첩에서 올리기'));
  await tester.pumpAndSettle();
}

FakeMediaPicker _picker() => FakeMediaPicker(
  next: PickedMedia(
    path: '/tmp/picked.png',
    kind: MediaKind.photo,
    sizeBytes: _png.length,
  ),
);

FakeMediaPicker _videoPicker() => FakeMediaPicker(
  next: const PickedMedia(
    path: '/tmp/picked.mov',
    kind: MediaKind.video,
    sizeBytes: 80 * 1024 * 1024,
  ),
);

CoraPrimaryButton _add(WidgetTester tester) => tester.widget(
  find.ancestor(
    of: find.text('대표 게시물에 추가'),
    matching: find.byType(CoraPrimaryButton),
  ),
);

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(
    find.byKey(FeaturedPostComposePage.captionFieldKey),
    text,
  );
  await tester.pump();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets(
    'asks the picker for a photo or video, photos shrunk to 2048 at quality 85',
    (tester) async {
      final picker = _picker();
      await _openCompose(
        tester,
        FakeFeaturedPostsRepository(),
        picker: picker,
        uploader: FakePhotoUploader(),
      );

      expect(picker.pickCalls, 1);
      expect(picker.lastAllowVideo, isTrue);
      expect(picker.lastMaxPhotoSide, 2048);
      expect(picker.lastPhotoQuality, 85);
      expect(topPath(tester), AppRoutes.creatorFeaturedPostsCompose);
      expect(find.text('새 콘텐츠'), findsOneWidget);
      expect(find.text('한 줄 설명'), findsOneWidget);
      // 미리 보기 위 표지: 사진은 `사진`이다.
      expect(find.text('사진'), findsOneWidget);
      expect(find.textContaining('릴스'), findsNothing);
      // 분야 꼬리표 줄과 "좋아요를 많이 받은…" 안내는 뺐다.
      expect(find.textContaining('좋아요를 많이 받은'), findsNothing);
      expect(find.textContaining('#'), findsNothing);
    },
  );

  testWidgets('stays on the list when the picker is closed without a choice', (
    tester,
  ) async {
    await _openCompose(
      tester,
      FakeFeaturedPostsRepository(),
      picker: FakeMediaPicker(),
      uploader: FakePhotoUploader(),
    );

    expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
  });

  testWidgets('requires a one-line caption of up to 40 characters', (
    tester,
  ) async {
    await _openCompose(
      tester,
      FakeFeaturedPostsRepository(),
      picker: _picker(),
      uploader: FakePhotoUploader(),
    );
    expect(_add(tester).onPressed, isNull);

    await _type(tester, '   ');
    expect(_add(tester).onPressed, isNull);

    await _type(tester, '출근 전 30초, 오늘의 손목 루틴');
    expect(_add(tester).onPressed, isNotNull);

    // 41번째 글자부터는 들어가지 않는다.
    await _type(tester, '가' * 50);
    final field = tester.widget<TextField>(
      find.byKey(FeaturedPostComposePage.captionFieldKey),
    );
    expect(field.controller!.text.length, 40);
  });

  testWidgets('uploads the resized photo with the featuredPost purpose', (
    tester,
  ) async {
    final repo = FakeFeaturedPostsRepository();
    final uploader = FakePhotoUploader()..path = 'featured-posts/user-1/p.png';
    await _openCompose(tester, repo, picker: _picker(), uploader: uploader);
    await _type(tester, '  출근 전 30초  ');

    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(uploader.uploadCalls, 1);
    expect(uploader.lastPurpose, PhotoPurpose.featuredPost);
    expect(uploader.lastContentType, 'image/png');
    expect(uploader.lastBytes, _png);
    // 목록에는 사진첩 표지의 임시 게시물이 붙고 서버에는 아직 저장하지 않았다.
    expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
    expect(find.text('1 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);
    expect(find.text('출근 전 30초'), findsOneWidget);
    expect(find.text('사진첩'), findsOneWidget);
    expect(repo.saved, isEmpty);

    await tester.tap(find.text('저장하기'));
    await tester.pumpAndSettle();
    final sent = repo.saved.single.single;
    expect(sent.mediaPath, 'featured-posts/user-1/p.png');
    expect(sent.caption, '출근 전 30초');
    expect(sent.thumbnailPath, isNull);
    expect(sent.instagramMediaId, isNull);
  });

  testWidgets('toasts a message and keeps the caption when the upload fails', (
    tester,
  ) async {
    final uploader = FakePhotoUploader()..fail = true;
    await _openCompose(
      tester,
      FakeFeaturedPostsRepository(),
      picker: _picker(),
      uploader: uploader,
    );
    await _type(tester, '한 줄');

    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    // 토스트로만 뜨고 추가 단추 위 본문에는 남지 않는다.
    expect(find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(FeaturedPostComposePage),
        matching: find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );
    expect(topPath(tester), AppRoutes.creatorFeaturedPostsCompose);
    expect(_add(tester).onPressed, isNotNull);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();
    expect(find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('tells a photo over 5MB is too large', (tester) async {
    await _openCompose(
      tester,
      FakeFeaturedPostsRepository(),
      picker: _picker(),
      uploader: FakePhotoUploader(),
      reader: FakePickedFileReader(Uint8List(maxPhotoBytes + 1)),
    );
    await _type(tester, '한 줄');

    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(find.text('사진이 너무 커요. 5MB 이하로 골라 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('replaces a post from the sheet with a gallery photo', (
    tester,
  ) async {
    final repo = FakeFeaturedPostsRepository(
      posts: [savedPost(1), savedPost(2)],
    );
    await pumpCreatorApp(
      tester,
      overrides: [
        featuredPostsRepositoryProvider.overrideWithValue(repo),
        mediaPickerProvider.overrideWithValue(_picker()),
        photoUploaderProvider.overrideWithValue(FakePhotoUploader()),
        pickedFileReaderProvider.overrideWithValue(FakePickedFileReader(_png)),
      ],
    );
    routerOf(tester).push(AppRoutes.creatorFeaturedPosts);
    await tester.pumpAndSettle();
    await tester.tap(find.text('게시물 1'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('사진첩에서 골라 교체'));
    await tester.pumpAndSettle();
    await _type(tester, '새 사진');

    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(find.text('2 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);
    expect(find.text('게시물 1'), findsNothing);
    expect(find.text('새 사진'), findsOneWidget);
    expect(find.text('게시물 2'), findsOneWidget);
  });

  testWidgets('does not open without a picked file', (tester) async {
    await pumpCreatorApp(tester);

    routerOf(tester).push(AppRoutes.creatorFeaturedPostsCompose);
    await tester.pumpAndSettle();

    expect(topPath(tester), isNot(AppRoutes.creatorFeaturedPostsCompose));
  });

  testWidgets('does not overflow at 1.3x text scale in the dark theme', (
    tester,
  ) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await _openCompose(
      tester,
      FakeFeaturedPostsRepository(),
      picker: _picker(),
      uploader: FakePhotoUploader(),
      largeText: true,
    );
    await _type(tester, '가' * 40);

    expect(tester.takeException(), isNull);
  });

  group('gallery video', () {
    testWidgets(
      'shows the preparing state, then the reel badge and the poster',
      (tester) async {
        final preparer = FakeMediaPreparer()..hold = Completer<void>();
        await _openCompose(
          tester,
          FakeFeaturedPostsRepository(),
          picker: _videoPicker(),
          uploader: FakePhotoUploader(),
          preparer: preparer,
        );

        expect(find.text('영상을 준비하고 있어요'), findsOneWidget);
        expect(find.textContaining('릴스'), findsNothing);
        await _type(tester, '한 줄');
        // 준비가 끝나기 전에는 추가할 수 없다.
        expect(_add(tester).onPressed, isNull);

        preparer.hold!.complete();
        await tester.pumpAndSettle();

        expect(find.text('영상을 준비하고 있어요'), findsNothing);
        expect(find.text('릴스 0:30'), findsOneWidget);
        expect(find.text('사진'), findsNothing);
        expect(_add(tester).onPressed, isNotNull);
        expect(find.byType(Image), findsWidgets);
      },
    );

    testWidgets('shows the progress while uploading', (tester) async {
      final video = FakeFeaturedVideoUploader()
        ..progress = [0.4]
        ..hold = Completer<void>();
      await _openCompose(
        tester,
        FakeFeaturedPostsRepository(),
        picker: _videoPicker(),
        uploader: FakePhotoUploader(),
        video: video,
      );
      await _type(tester, '한 줄');

      await tester.tap(find.text('대표 게시물에 추가'));
      await tester.pump();
      await tester.pump();

      expect(find.text('올리는 중이에요 40%'), findsOneWidget);
      expect(_add(tester).onPressed, isNull);

      video.hold!.complete();
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
    });

    testWidgets(
      'uploads the poster, then the video, then adds the post to the list',
      (tester) async {
        final repo = FakeFeaturedPostsRepository();
        final log = <String>[];
        final photos = FakePhotoUploader()
          ..log = log
          ..path = 'featured-posts/user-1/poster.jpg';
        final video = FakeFeaturedVideoUploader(log: log)
          ..path = 'featured-videos/user-1/v.mp4';
        await _openCompose(
          tester,
          repo,
          picker: _videoPicker(),
          uploader: photos,
          video: video,
        );
        await _type(tester, '출근 전 30초');

        await tester.tap(find.text('대표 게시물에 추가'));
        await tester.pumpAndSettle();

        expect(log, ['poster', 'video']);
        expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
        expect(find.text('1 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);
        expect(find.text('출근 전 30초'), findsOneWidget);
        // 목록 칸의 길이 표지.
        expect(find.text('릴스 0:30'), findsOneWidget);
        expect(repo.saved, isEmpty);

        await tester.tap(find.text('저장하기'));
        await tester.pumpAndSettle();
        final sent = repo.saved.single.single;
        expect(sent.kind, FeaturedPostKind.video);
        expect(sent.thumbnailPath, 'featured-posts/user-1/poster.jpg');
        expect(sent.videoPath, 'featured-videos/user-1/v.mp4');
        expect(sent.durationSec, 30);
      },
    );

    testWidgets('blocks a video longer than 60 seconds before encoding', (
      tester,
    ) async {
      final preparer = FakeMediaPreparer();
      await _openCompose(
        tester,
        FakeFeaturedPostsRepository(),
        picker: FakeMediaPicker(
          next: const PickedMedia(
            path: '/tmp/long.mov',
            kind: MediaKind.video,
            sizeBytes: 1,
            duration: Duration(seconds: 61),
          ),
        ),
        uploader: FakePhotoUploader(),
        preparer: preparer,
      );
      await _type(tester, '한 줄');

      expect(find.text('60초가 넘는 영상은 올릴 수 없어요.'), findsOneWidget);
      expect(preparer.prepared, isEmpty);
      expect(_add(tester).onPressed, isNull);
    });

    testWidgets(
      'shows the preparer message for a video over 60 seconds it measured itself',
      (tester) async {
        final preparer = FakeMediaPreparer()
          ..error = const MediaTooLongException();
        await _openCompose(
          tester,
          FakeFeaturedPostsRepository(),
          picker: _videoPicker(),
          uploader: FakePhotoUploader(),
          preparer: preparer,
        );

        expect(find.text('60초가 넘는 영상은 올릴 수 없어요.'), findsOneWidget);
        expect(find.text('영상을 준비하고 있어요'), findsNothing);
      },
    );

    testWidgets('shows the size message for an oversized video', (
      tester,
    ) async {
      final preparer = FakeMediaPreparer()
        ..error = const MediaTooLargeException();
      await _openCompose(
        tester,
        FakeFeaturedPostsRepository(),
        picker: _videoPicker(),
        uploader: FakePhotoUploader(),
        preparer: preparer,
      );

      expect(find.text('영상이 너무 커요. 100MB 이하로 골라 주세요.'), findsOneWidget);
    });

    testWidgets(
      'toasts a retry message when the upload fails and keeps the caption',
      (tester) async {
        final video = FakeFeaturedVideoUploader()
          ..error = const FeaturedVideoUploadException();
        await _openCompose(
          tester,
          FakeFeaturedPostsRepository(),
          picker: _videoPicker(),
          uploader: FakePhotoUploader(),
          video: video,
        );
        await _type(tester, '한 줄');

        await tester.tap(find.text('대표 게시물에 추가'));
        await tester.pumpAndSettle();

        expect(find.text('올리지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
        expect(topPath(tester), AppRoutes.creatorFeaturedPostsCompose);
        expect(_add(tester).onPressed, isNotNull);
        await tester.pump(const Duration(seconds: 4));
      },
    );

    testWidgets('cancels the upload when leaving the page', (tester) async {
      final video = FakeFeaturedVideoUploader()..hold = Completer<void>();
      final repo = FakeFeaturedPostsRepository();
      await _openCompose(
        tester,
        repo,
        picker: _videoPicker(),
        uploader: FakePhotoUploader(),
        video: video,
      );
      await _type(tester, '한 줄');
      await tester.tap(find.text('대표 게시물에 추가'));
      await tester.pump();
      await tester.pump();
      expect(video.uploadCalls, 1);

      // 올리는 중에 닫기를 누르면 묻지 않고 나간다.
      await tester.tap(find.bySemanticsLabel('닫기'));
      await tester.pumpAndSettle();

      expect(video.cancelCalls, 1);
      expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
      expect(find.text('0 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);
      expect(find.text('저장하기'), findsNothing);
    });

    testWidgets('does not overflow at 1.3x text scale in the dark theme', (
      tester,
    ) async {
      tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final video = FakeFeaturedVideoUploader()
        ..progress = [0.4]
        ..hold = Completer<void>();
      await _openCompose(
        tester,
        FakeFeaturedPostsRepository(),
        picker: _videoPicker(),
        uploader: FakePhotoUploader(),
        video: video,
        largeText: true,
      );
      await _type(tester, '가' * 40);
      await tester.tap(find.text('대표 게시물에 추가'));
      await tester.pump();
      await tester.pump();

      expect(find.text('올리는 중이에요 40%'), findsOneWidget);
      expect(tester.takeException(), isNull);

      video.hold!.complete();
      await tester.pumpAndSettle();
    });
  });
}

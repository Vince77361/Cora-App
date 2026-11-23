import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/production/domain/draft_media_picker.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/draft_upload_session.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/draft_arrival.dart';
import 'package:cora/features/production/presentation/pages/draft_upload_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'draft_fakes.dart';
import 'draft_fixtures.dart';
import 'fake_production_repository.dart';

class _Rig {
  final repo = FakeProductionRepository();
  final uploader = FakeDraftUploader();
  final picker = FakeDraftMediaPicker();
  final sessions = InMemoryDraftUploadSessionStore();
  Object? arrivedExtra;
  String? arrivedLocation;
}

Future<_Rig> _pump(
  WidgetTester tester, {
  DraftOverview? overview,
  bool largeText = false,
  ThemeData? theme,
}) async {
  if (largeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final rig = _Rig();
  rig.repo.overview = overview ?? emptyOverview();
  final router = GoRouter(
    initialLocation: '/start',
    routes: [
      GoRoute(
        path: '/start',
        builder: (context, state) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () => context.push(
                AppRoutes.collaborationDraftUpload(draftCollabId),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: AppRoutes.collaborationDraftUploadPattern,
        builder: (context, state) =>
            DraftUploadPage(collaborationId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: AppRoutes.collaborationDraftsPattern,
        builder: (context, state) {
          rig.arrivedExtra = state.extra;
          rig.arrivedLocation = state.uri.path;
          return const Scaffold(body: Text('drafts-page'));
        },
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        productionRepositoryProvider.overrideWithValue(rig.repo),
        draftUploaderProvider.overrideWithValue(rig.uploader),
        draftMediaPickerProvider.overrideWithValue(rig.picker),
        draftUploadSessionStoreProvider.overrideWithValue(rig.sessions),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return rig;
}

PickedVideo _clip({Duration d = const Duration(seconds: 30)}) =>
    PickedVideo(path: '/tmp/clip.mp4', sizeBytes: 1000, duration: d);

Future<void> _pickAndStart(WidgetTester tester, _Rig rig) async {
  rig.picker.video = _clip();
  await tester.tap(find.text('영상 고르기'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('초안 v1 올리기'));
  await tester.pump();
  await tester.pump();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets(
    'shows the video guide, the pick button and a disabled upload button',
    (tester) async {
      await _pump(tester);

      expect(find.text('초안 올리기'), findsOneWidget);
      expect(find.text('3분, 300MB 이하의 MP4나 MOV 영상을 올려 주세요.'), findsOneWidget);
      expect(find.text('영상 고르기'), findsOneWidget);
      final button = find.bySemanticsLabel('초안 v1 올리기');
      expect(button, findsOneWidget);
      expect(
        tester.getSemantics(button),
        isSemantics(isButton: true, isEnabled: false, hasTapAction: false),
      );
    },
  );

  testWidgets('rejects a video longer than three minutes before uploading', (
    tester,
  ) async {
    final rig = await _pump(tester);
    rig.picker.video = _clip(d: const Duration(seconds: 200));

    await tester.tap(find.text('영상 고르기'));
    await tester.pumpAndSettle();

    expect(find.text('3분이 넘는 영상은 올릴 수 없어요.'), findsOneWidget);
    await tester.tap(find.text('초안 v1 올리기'), warnIfMissed: false);
    await tester.pump();
    expect(rig.repo.createdManifests, isEmpty);
  });

  testWidgets('shows progress, pause and resume while uploading', (
    tester,
  ) async {
    final rig = await _pump(tester);
    await _pickAndStart(tester, rig);

    await rig.uploader.emit('file-1', 420, 1000, UploadState.running);
    await tester.pump();
    expect(find.text('올리는 중 42%'), findsOneWidget);
    // 올리는 중에는 다시 고를 수 없다.
    await tester.tap(find.text('영상 고르기'), warnIfMissed: false);
    await tester.pump();
    expect(rig.picker.videoPicks, 1);

    await rig.uploader.emit('file-1', 420, 1000, UploadState.paused);
    await tester.pump();
    expect(find.text('연결이 끊겨 멈췄어요. 다시 연결되면 이어서 올려요.'), findsOneWidget);
    expect(find.text('이어 올리기'), findsOneWidget);

    await tester.tap(find.text('이어 올리기'));
    await tester.pump();
    await tester.pump();
    expect(rig.repo.reissueCount, 1);
    expect(rig.uploader.startCount('file-1'), 2);
    await rig.uploader.emit('file-1', 600, 1000, UploadState.running);
    await tester.pump();
    expect(find.text('올리는 중 60%'), findsOneWidget);
  });

  testWidgets(
    'goes to the drafts page with the uploaded notice after submitting',
    (tester) async {
      final rig = await _pump(tester);
      await _pickAndStart(tester, rig);

      await rig.uploader.emit('file-1', 1000, 1000, UploadState.done);
      await tester.pumpAndSettle();

      expect(rig.repo.completedDrafts, ['draft-up']);
      expect(find.text('drafts-page'), findsOneWidget);
      expect(rig.arrivedLocation, AppRoutes.collaborationDrafts(draftCollabId));
      expect((rig.arrivedExtra as DraftArrival).version, 1);
    },
  );

  testWidgets('asks before leaving mid-upload and keeps uploading on 계속 올리기', (
    tester,
  ) async {
    final rig = await _pump(tester);
    await _pickAndStart(tester, rig);

    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();
    expect(find.text('올리기를 그만둘까요? 올린 파일은 지워져요.'), findsOneWidget);

    await tester.tap(find.text('계속 올리기'));
    await tester.pumpAndSettle();
    expect(find.text('올리기를 그만둘까요? 올린 파일은 지워져요.'), findsNothing);
    expect(rig.repo.abandonedDrafts, isEmpty);
    expect(find.text('초안 올리기'), findsOneWidget);
  });

  testWidgets('leaving after 그만두기 discards the draft and closes the page', (
    tester,
  ) async {
    final rig = await _pump(tester);
    await _pickAndStart(tester, rig);

    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('그만두기'));
    await tester.pumpAndSettle();

    expect(rig.uploader.cancelled, ['file-1']);
    expect(rig.repo.abandonedDrafts, ['draft-up']);
    expect(rig.sessions.sessions, isEmpty);
    expect(find.text('open'), findsOneWidget, reason: 'back on the first page');
  });

  testWidgets('leaving without starting needs no confirmation', (tester) async {
    await _pump(tester);

    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();

    expect(find.text('open'), findsOneWidget);
  });

  testWidgets(
    'card news asks for up to ten photos and blog shows the remaining characters',
    (tester) async {
      await _pump(
        tester,
        overview: emptyOverview(format: DraftFormat.cardNews),
      );
      expect(find.text('사진 고르기 (최대 10장)'), findsOneWidget);
    },
  );

  testWidgets(
    'blog shows the body field, remaining characters and optional photos',
    (tester) async {
      await _pump(tester, overview: emptyOverview(format: DraftFormat.blog));

      expect(find.text('본문'), findsOneWidget);
      expect(find.text('남은 글자 5,000자'), findsOneWidget);
      expect(find.text('사진 고르기 (선택, 최대 10장)'), findsOneWidget);

      await tester.enterText(find.byType(TextField), '안녕하세요');
      await tester.pump();
      expect(find.text('남은 글자 4,995자'), findsOneWidget);
    },
  );

  testWidgets('several pieces get their own cards', (tester) async {
    await _pump(tester, overview: emptyOverview(pieces: 2));
    expect(find.text('1편'), findsOneWidget);
    expect(find.text('2편'), findsOneWidget);
    expect(find.text('영상 고르기'), findsNWidgets(2));
  });

  testWidgets('does not overflow at 1.3x text scale and in the dark theme', (
    tester,
  ) async {
    final rig = await _pump(
      tester,
      largeText: true,
      theme: coraDarkTheme,
      overview: emptyOverview(pieces: 2),
    );
    rig.picker.video = _clip(d: const Duration(seconds: 200));
    await tester.tap(find.text('영상 고르기').first);
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
  });
}

import 'dart:io';

import 'package:cora/features/production/domain/draft_media_picker.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/draft_upload_session.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/viewmodels/draft_upload_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'draft_fakes.dart';
import 'draft_fixtures.dart';
import 'fake_production_repository.dart';

class _Rig {
  _Rig(this.container, this.repo, this.uploader, this.picker, this.sessions);

  final ProviderContainer container;
  final FakeProductionRepository repo;
  final FakeDraftUploader uploader;
  final FakeDraftMediaPicker picker;
  final InMemoryDraftUploadSessionStore sessions;

  DraftUploadViewModel get vm =>
      container.read(draftUploadViewModelProvider(draftCollabId).notifier);
  DraftUploadState get state =>
      container.read(draftUploadViewModelProvider(draftCollabId)).requireValue;
}

Future<_Rig> _open({
  DraftOverview? overview,
  InMemoryDraftUploadSessionStore? sessions,
  DraftUpload? upload,
}) async {
  final repo = FakeProductionRepository()
    ..overview = overview ?? emptyOverview();
  if (upload != null) repo.upload = upload;
  final uploader = FakeDraftUploader();
  final picker = FakeDraftMediaPicker();
  final store = sessions ?? InMemoryDraftUploadSessionStore();
  final container = ProviderContainer(
    overrides: [
      productionRepositoryProvider.overrideWithValue(repo),
      draftUploaderProvider.overrideWithValue(uploader),
      draftMediaPickerProvider.overrideWithValue(picker),
      draftUploadSessionStoreProvider.overrideWithValue(store),
    ],
  );
  addTearDown(container.dispose);
  container.listen(draftUploadViewModelProvider(draftCollabId), (_, _) {});
  await container.read(draftUploadViewModelProvider(draftCollabId).future);
  return _Rig(container, repo, uploader, picker, store);
}

PickedVideo _video({
  String path = '/tmp/clip.mp4',
  int bytes = 1000,
  Duration? duration = const Duration(seconds: 30),
}) => PickedVideo(path: path, sizeBytes: bytes, duration: duration);

Future<void> _settle() => Future<void>.delayed(Duration.zero);

/// 실제 파일 읽기가 끝나기를 기다린다(가짜 시계가 아닌 일반 테스트다).
Future<void> _until(bool Function() cond) async {
  for (var i = 0; i < 200 && !cond(); i++) {
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

void main() {
  test('rejects a video longer than three minutes before uploading', () async {
    final rig = await _open();
    rig.picker.video = _video(duration: const Duration(seconds: 181));

    await rig.vm.pickVideo(1);

    expect(rig.state.pieces.single.error, '3분이 넘는 영상은 올릴 수 없어요.');
    expect(rig.state.canStart, isFalse);
    await rig.vm.start();
    expect(rig.repo.createdManifests, isEmpty);
  });

  test('accepts exactly three minutes and rounds a fraction up', () async {
    final rig = await _open();
    rig.picker.video = _video(duration: const Duration(seconds: 180));
    await rig.vm.pickVideo(1);
    expect(rig.state.canStart, isTrue);

    rig.picker.video = _video(duration: const Duration(milliseconds: 180200));
    await rig.vm.pickVideo(1);
    expect(rig.state.pieces.single.error, '3분이 넘는 영상은 올릴 수 없어요.');
  });

  test(
    'rejects a video over 300MB, a wrong format and an unreadable length',
    () async {
      final rig = await _open();

      rig.picker.video = _video(bytes: 314572801);
      await rig.vm.pickVideo(1);
      expect(rig.state.pieces.single.error, '300MB가 넘는 영상은 올릴 수 없어요.');

      rig.picker.video = _video(path: '/tmp/clip.avi');
      await rig.vm.pickVideo(1);
      expect(rig.state.pieces.single.error, 'MP4나 MOV 영상만 올릴 수 있어요.');

      rig.picker.video = _video(duration: null);
      await rig.vm.pickVideo(1);
      expect(rig.state.pieces.single.error, '영상 길이를 읽지 못했어요. 다른 영상을 골라 주세요.');

      rig.picker.video = _video(bytes: 314572800, path: '/tmp/a.MOV');
      await rig.vm.pickVideo(1);
      expect(rig.state.pieces.single.error, isNull);
      expect(rig.state.canStart, isTrue);
    },
  );

  test('limits photos to ten, five megabytes each and image formats', () async {
    final rig = await _open(
      overview: emptyOverview(format: DraftFormat.cardNews),
    );
    PickedDraftPhoto p(int i, {int bytes = 100, String ext = 'jpg'}) =>
        PickedDraftPhoto(path: '/tmp/$i.$ext', sizeBytes: bytes);

    rig.picker.photos = [for (var i = 0; i < 11; i++) p(i)];
    await rig.vm.pickPhotos(1);
    expect(rig.state.pieces.single.error, '사진은 10장까지 올릴 수 있어요.');
    expect(rig.state.canStart, isFalse);

    rig.picker.photos = [p(1, bytes: 5 * 1024 * 1024 + 1)];
    await rig.vm.pickPhotos(1);
    expect(rig.state.pieces.single.error, '5MB가 넘는 사진은 올릴 수 없어요.');

    rig.picker.photos = [p(1, ext: 'webp')];
    await rig.vm.pickPhotos(1);
    expect(rig.state.pieces.single.error, 'JPG, PNG, HEIC 사진만 올릴 수 있어요.');

    rig.picker.photos = [for (var i = 0; i < 10; i++) p(i)];
    await rig.vm.pickPhotos(1);
    expect(rig.state.pieces.single.error, isNull);
    expect(rig.state.canStart, isTrue);
  });

  test(
    'clips a blog body at 5000 characters and needs text to start',
    () async {
      final rig = await _open(
        overview: emptyOverview(format: DraftFormat.blog),
      );
      expect(rig.state.canStart, isFalse);

      rig.vm.setBody(1, '가' * 5100);
      expect(rig.state.pieces.single.bodyLength, 5000);
      expect(rig.state.canStart, isTrue);

      rig.vm.setBody(1, '   ');
      expect(rig.state.canStart, isFalse);
    },
  );

  test(
    'uploads the picked video, reports progress and submits the draft',
    () async {
      final rig = await _open();
      rig.picker.video = _video(
        bytes: 1000,
        duration: const Duration(milliseconds: 30400),
      );
      await rig.vm.pickVideo(1);

      final started = rig.vm.start();
      await _settle();
      await _settle();

      // 서버에 보낸 편 구성: 형식, 크기, 올림한 길이.
      final manifest = rig.repo.createdManifests.single.single;
      expect(manifest.pieceIndex, 1);
      expect(manifest.durationSec, 31);
      expect(manifest.files.single.contentType, 'video/mp4');
      expect(manifest.files.single.sizeBytes, 1000);
      expect(rig.sessions.sessions['draft-up']!.files, {
        'file-1': '/tmp/clip.mp4',
      });
      expect(rig.uploader.started.single.path, '/tmp/clip.mp4');
      expect(rig.state.phase, UploadPhase.uploading);

      await rig.uploader.emit('file-1', 250, 1000, UploadState.running);
      expect(rig.state.percent, 25);
      await rig.uploader.emit('file-1', 1000, 1000, UploadState.done);
      await started;
      await _settle();

      expect(rig.repo.completedDrafts, ['draft-up']);
      expect(rig.state.phase, UploadPhase.done);
      expect(rig.state.completedDraftId, 'draft-up');
      expect(rig.sessions.sessions, isEmpty);
    },
  );

  test('shows the paused state and resumes by reissuing tokens', () async {
    final rig = await _open();
    rig.picker.video = _video();
    await rig.vm.pickVideo(1);
    final started = rig.vm.start();
    await _settle();
    await _settle();

    await rig.uploader.emit('file-1', 400, 1000, UploadState.paused);
    expect(rig.state.phase, UploadPhase.paused);
    expect(rig.state.sent['file-1'], 400);

    final resumed = rig.vm.resume();
    await _settle();
    await _settle();
    expect(rig.repo.reissueCount, 1);
    expect(rig.uploader.startCount('file-1'), 2);
    expect(rig.state.phase, UploadPhase.uploading);

    await rig.uploader.emit('file-1', 1000, 1000, UploadState.done);
    await resumed;
    await started;
    await _settle();
    expect(rig.repo.completedDrafts, ['draft-up']);
  });

  test('a failed upload can be resumed and keeps the failure text', () async {
    final rig = await _open();
    rig.picker.video = _video();
    await rig.vm.pickVideo(1);
    rig.vm.start();
    await _settle();
    await _settle();

    await rig.uploader.emit('file-1', 0, 1000, UploadState.failed);
    expect(rig.state.phase, UploadPhase.failed);
    expect(rig.state.notice, '올리지 못했어요. 다시 시도해 주세요.');
  });

  test(
    'reissues tokens and resumes from the device after an app restart',
    () async {
      final dir = Directory.systemTemp.createTempSync('upload_vm');
      addTearDown(() => dir.deleteSync(recursive: true));
      final file = File('${dir.path}/clip.mp4')
        ..writeAsBytesSync(List.filled(40, 1));
      final sessions = InMemoryDraftUploadSessionStore()
        ..sessions['draft-up'] = DraftUploadSession(
          version: 1,
          files: {'file-1': file.path},
        );
      final rig = await _open(
        sessions: sessions,
        overview: emptyOverview().copyWith(
          uploading: DraftUploading(
            draftId: 'draft-up',
            version: 1,
            createdAt: DateTime.utc(2026, 11, 22),
          ),
        ),
      );
      await _until(() => rig.uploader.started.isNotEmpty);

      expect(rig.repo.reissueCount, 1);
      expect(rig.uploader.started.single.path, file.path);
      expect(rig.uploader.started.single.target.token, 'token-1');
      expect(rig.state.phase, UploadPhase.uploading);
      expect(rig.state.total['file-1'], 40);
      expect(rig.state.showsPicks, isFalse);
    },
  );

  test(
    'does not upload a file again that finished before the restart',
    () async {
      final dir = Directory.systemTemp.createTempSync('upload_vm');
      addTearDown(() => dir.deleteSync(recursive: true));
      final a = File('${dir.path}/a.jpg')..writeAsBytesSync([1, 2, 3]);
      final b = File('${dir.path}/b.jpg')..writeAsBytesSync([4, 5]);
      final sessions = InMemoryDraftUploadSessionStore()
        ..sessions['draft-up'] = DraftUploadSession(
          version: 1,
          files: {'file-1': a.path, 'file-2': b.path},
          done: {'file-1'},
        );
      final rig = await _open(
        sessions: sessions,
        upload: sampleUpload(paths: ['col/v1/p1/1-a.jpg', 'col/v1/p1/2-b.jpg']),
        overview: emptyOverview(format: DraftFormat.cardNews).copyWith(
          uploading: DraftUploading(
            draftId: 'draft-up',
            version: 1,
            createdAt: DateTime.utc(2026, 11, 22),
          ),
        ),
      );
      await _until(() => rig.uploader.started.isNotEmpty);

      expect(rig.uploader.started.map((s) => s.target.fileId), ['file-2']);
    // 이미 끝난 파일은 보낸 바이트가 전체로 잡혀 진행률이 실제보다 낮게 보이지 않는다.
    expect(rig.state.sent['file-1'], 3);
    expect(rig.state.percent, 60);
    },
  );

  test(
    'abandon cancels every file, drops the session and discards the draft',
    () async {
      final rig = await _open();
      rig.picker.video = _video();
      await rig.vm.pickVideo(1);
      rig.vm.start();
      await _settle();
      await _settle();

      await rig.vm.abandon();

      expect(rig.uploader.cancelled, ['file-1']);
      expect(rig.repo.abandonedDrafts, ['draft-up']);
      expect(rig.sessions.sessions, isEmpty);
    },
  );

  test('shows the server message when the version cannot be created', () async {
    final rig = await _open();
    rig.repo.failDraftAction = const ProductionFailure(
      conflict: true,
      message: '합의한 수정 횟수를 다 썼어요.',
    );
    rig.picker.video = _video();
    await rig.vm.pickVideo(1);

    await rig.vm.start();

    expect(rig.state.notice, '합의한 수정 횟수를 다 썼어요.');
    expect(rig.state.phase, UploadPhase.picking);
    expect(rig.uploader.started, isEmpty);
  });

  test(
    'maps server targets to local files by the piece and order in the path',
    () async {
      final rig = await _open(
        overview: emptyOverview(format: DraftFormat.cardNews),
        upload: sampleUpload(paths: ['c/v1/p1/2-bbb.jpg', 'c/v1/p1/1-aaa.jpg']),
      );
      rig.picker.photos = const [
        PickedDraftPhoto(path: '/tmp/first.jpg', sizeBytes: 10),
        PickedDraftPhoto(path: '/tmp/second.jpg', sizeBytes: 20),
      ];
      await rig.vm.pickPhotos(1);

      rig.vm.start();
      await _settle();
      await _settle();

      // 서버가 순서를 뒤집어 줘도 경로의 파일 순서로 짝을 맞춘다.
      expect(rig.sessions.sessions['draft-up']!.files, {
        'file-1': '/tmp/second.jpg',
        'file-2': '/tmp/first.jpg',
      });
    },
  );
}

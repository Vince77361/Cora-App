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

// 마지막 조각을 보낸 직후(제출 전) 앱이 꺼졌다 돌아오거나 다시 시도하면, 서버는 토큰을 다시 받을 때 이미 다 올라간 파일을
// uploadedFileIds로 알리고 그 파일의 토큰은 주지 않는다. 앱은 그 파일을 다시 올리지 않고 곧바로 제출한다.

class _Rig {
  _Rig(this.container, this.repo, this.uploader, this.picker);

  final ProviderContainer container;
  final FakeProductionRepository repo;
  final FakeDraftUploader uploader;
  final FakeDraftMediaPicker picker;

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
  final container = ProviderContainer(
    overrides: [
      productionRepositoryProvider.overrideWithValue(repo),
      draftUploaderProvider.overrideWithValue(uploader),
      draftMediaPickerProvider.overrideWithValue(picker),
      draftUploadSessionStoreProvider.overrideWithValue(
        sessions ?? InMemoryDraftUploadSessionStore(),
      ),
    ],
  );
  addTearDown(container.dispose);
  container.listen(draftUploadViewModelProvider(draftCollabId), (_, _) {});
  await container.read(draftUploadViewModelProvider(draftCollabId).future);
  return _Rig(container, repo, uploader, picker);
}

Future<void> _until(bool Function() cond) async {
  for (var i = 0; i < 200 && !cond(); i++) {
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

DraftUploading _uploading() => DraftUploading(
  draftId: 'draft-up',
  version: 1,
  createdAt: DateTime.utc(2026, 11, 22),
);

void main() {
  test(
    'submits right away after an app restart when the server says the file is already uploaded',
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
        upload: const DraftUpload(
          draftId: 'draft-up',
          version: 1,
          targets: [],
          uploadedFileIds: ['file-1'],
        ),
        overview: emptyOverview().copyWith(uploading: _uploading()),
      );
      await _until(() => rig.repo.completedDrafts.isNotEmpty);

      expect(rig.repo.reissueCount, 1);
      expect(rig.uploader.started, isEmpty);
      expect(rig.repo.completedDrafts, ['draft-up']);
      expect(rig.state.phase, UploadPhase.done);
      expect(rig.state.completedDraftId, 'draft-up');
      // 이미 올라간 파일은 보낸 바이트가 전체로 잡혀 진행률이 100%다.
      expect(rig.state.sent['file-1'], 40);
      expect(rig.state.percent, 100);
      expect(sessions.sessions['draft-up'], isNull);
    },
  );

  test(
    'submits instead of uploading again when a failed upload is resumed and the file is already uploaded',
    () async {
      final rig = await _open();
      rig.picker.video = PickedVideo(
        path: '/tmp/clip.mp4',
        sizeBytes: 1000,
        duration: const Duration(seconds: 30),
      );
      await rig.vm.pickVideo(1);
      rig.vm.start();
      await _settle();
      await _settle();
      await rig.uploader.emit('file-1', 1000, 1000, UploadState.failed);
      expect(rig.state.phase, UploadPhase.failed);

      rig.repo.upload = const DraftUpload(
        draftId: 'draft-up',
        version: 1,
        targets: [],
        uploadedFileIds: ['file-1'],
      );
      await rig.vm.resume();
      await _until(() => rig.repo.completedDrafts.isNotEmpty);

      expect(rig.uploader.startCount('file-1'), 1);
      expect(rig.repo.completedDrafts, ['draft-up']);
      expect(rig.state.phase, UploadPhase.done);
    },
  );

  test(
    'uploads only the file that is not uploaded yet, then submits once',
    () async {
      final dir = Directory.systemTemp.createTempSync('upload_vm');
      addTearDown(() => dir.deleteSync(recursive: true));
      final a = File('${dir.path}/a.jpg')..writeAsBytesSync([1, 2, 3]);
      final b = File('${dir.path}/b.jpg')..writeAsBytesSync([4, 5]);
      final sessions = InMemoryDraftUploadSessionStore()
        ..sessions['draft-up'] = DraftUploadSession(
          version: 1,
          files: {'file-1': a.path, 'file-2': b.path},
        );
      final all = sampleUpload(
        paths: ['col/v1/p1/1-a.jpg', 'col/v1/p1/2-b.jpg'],
      );
      final rig = await _open(
        sessions: sessions,
        upload: DraftUpload(
          draftId: 'draft-up',
          version: 1,
          targets: [all.targets[1]],
          uploadedFileIds: const ['file-1'],
        ),
        overview: emptyOverview(
          format: DraftFormat.cardNews,
        ).copyWith(uploading: _uploading()),
      );
      await _until(() => rig.uploader.started.isNotEmpty);

      expect(rig.uploader.started.map((s) => s.target.fileId), ['file-2']);
      expect(rig.repo.completedDrafts, isEmpty);
      expect(rig.state.sent['file-1'], 3);
      // 올린 것으로 알려 준 파일은 기기에도 끝난 것으로 적어 다음에 다시 올리지 않는다.
      expect(sessions.sessions['draft-up']?.done, {'file-1'});

      await rig.uploader.emit('file-2', 2, 2, UploadState.done);
      await _until(() => rig.repo.completedDrafts.isNotEmpty);
      expect(rig.repo.completedDrafts, ['draft-up']);
    },
  );
}

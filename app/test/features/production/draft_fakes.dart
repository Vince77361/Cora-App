import 'dart:async';

import 'package:cora/features/production/data/upload_support.dart';
import 'package:cora/features/production/domain/draft_media_picker.dart';
import 'package:cora/features/production/domain/draft_upload_session.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';

/// 손으로 쓴 가짜 올리기. 파일마다 스트림을 열어 두고 테스트가 진행을 직접 내보낸다.
class FakeDraftUploader implements DraftUploader {
  final started = <({UploadTarget target, String path})>[];
  final cancelled = <String>[];
  final _controllers = <String, StreamController<UploadProgress>>{};

  @override
  Stream<UploadProgress> upload(UploadTarget target, String localFilePath) {
    started.add((target: target, path: localFilePath));
    _controllers[target.fileId]?.close();
    final controller = StreamController<UploadProgress>();
    _controllers[target.fileId] = controller;
    return controller.stream;
  }

  @override
  Future<void> cancel(String fileId) async {
    cancelled.add(fileId);
    await _controllers[fileId]?.close();
  }

  int startCount(String fileId) =>
      started.where((s) => s.target.fileId == fileId).length;

  /// [fileId]의 가장 최근 올리기에 진행을 내보낸다.
  Future<void> emit(
    String fileId,
    int sent,
    int total,
    UploadState state,
  ) async {
    final c = _controllers[fileId]!;
    c.add(
      UploadProgress(
        fileId: fileId,
        sentBytes: sent,
        totalBytes: total,
        state: state,
      ),
    );
    if (state == UploadState.done || state == UploadState.failed) {
      await c.close();
    }
    // 위젯 테스트의 가짜 시계에서는 Future.delayed가 끝나지 않는다. 마이크로태스크만 비워 구독자가 받게 한다.
    for (var i = 0; i < 5; i++) {
      await Future<void>.value();
    }
  }
}

/// 고르는 것을 테스트가 정한다.
class FakeDraftMediaPicker implements DraftMediaPicker {
  PickedVideo? video;
  List<PickedDraftPhoto> photos = const [];
  int videoPicks = 0;
  int photoPicks = 0;

  @override
  Future<PickedVideo?> pickVideo() async {
    videoPicks++;
    return video;
  }

  @override
  Future<List<PickedDraftPhoto>> pickPhotos() async {
    photoPicks++;
    return photos;
  }
}

class InMemoryDraftUploadSessionStore implements DraftUploadSessionStore {
  final sessions = <String, DraftUploadSession>{};

  @override
  Future<DraftUploadSession?> read(String draftId) async => sessions[draftId];

  @override
  Future<void> write(String draftId, DraftUploadSession session) async =>
      sessions[draftId] = session;

  @override
  Future<void> clear(String draftId) async => sessions.remove(draftId);
}

class InMemoryUploadRecordStore implements UploadRecordStore {
  final records = <String, UploadRecord>{};

  /// 쓰기가 이만큼 걸린다(느린 저장소에서 취소와 쓰기가 겹치는 경우).
  Duration writeDelay = Duration.zero;

  @override
  Future<UploadRecord?> read(String fileId) async => records[fileId];

  @override
  Future<void> write(String fileId, UploadRecord record) async {
    if (writeDelay > Duration.zero) await Future<void>.delayed(writeDelay);
    records[fileId] = record;
  }

  @override
  Future<void> clear(String fileId) async => records.remove(fileId);
}

/// 연결 상태를 테스트가 정한다.
class FakeConnectivity implements ConnectivityMonitor {
  bool online = true;
  final _controller = StreamController<bool>.broadcast();

  @override
  Future<bool> isOnline() async => online;

  @override
  Stream<bool> get changes => _controller.stream;

  void set(bool value) {
    online = value;
    _controller.add(value);
  }
}

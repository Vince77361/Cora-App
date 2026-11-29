// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 편 하나가 올릴 것의 요약. 서버가 파일 경로와 올리기 토큰을 만들 때 쓴다.
class FileManifest {
  const FileManifest({required this.contentType, required this.sizeBytes});

  final String contentType;
  final int sizeBytes;
}

class PieceManifest {
  const PieceManifest({
    required this.pieceIndex,
    this.durationSec,
    this.bodyText,
    this.files = const [],
  });

  final int pieceIndex;

  /// 영상 편만.
  final int? durationSec;

  /// 블로그 편만.
  final String? bodyText;
  final List<FileManifest> files;
}

/// 파일 하나를 올릴 곳. 서버가 판본을 만들 때 파일마다 하나씩 준다.
class UploadTarget {
  const UploadTarget({
    required this.draftId,
    required this.fileId,
    required this.path,
    required this.endpoint,
    required this.token,
    required this.expiresAt,
    required this.contentType,
  });

  final String draftId;
  final String fileId;

  /// 저장소 안의 경로(서버가 정한다).
  final String path;

  /// 이어 올리기(TUS) 주소.
  final String endpoint;

  /// 서명된 올리기 토큰(2시간). 비밀값이라 기기에 저장하지 않고 로그에 남기지 않는다.
  final String token;
  final DateTime expiresAt;
  final String contentType;

  UploadTarget withToken(String token, DateTime expiresAt) => UploadTarget(
    draftId: draftId,
    fileId: fileId,
    path: path,
    endpoint: endpoint,
    token: token,
    expiresAt: expiresAt,
    contentType: contentType,
  );
}

/// 판본을 만들거나 토큰을 다시 받았을 때 서버의 답.
class DraftUpload {
  const DraftUpload({
    required this.draftId,
    required this.version,
    required this.targets,
    this.uploadedFileIds = const [],
  });

  final String draftId;
  final int version;

  /// 아직 올릴 파일. 토큰을 다시 받을 때는 이미 다 올라간 파일이 빠진다.
  final List<UploadTarget> targets;

  /// 토큰을 다시 받을 때 서버가 선언한 크기·형식 그대로 가진 파일. 다시 올리지 않고 제출만 하면 된다.
  final List<String> uploadedFileIds;
}

enum UploadState { running, paused, done, failed }

/// 파일 하나의 올리기 진행. [sentBytes]는 서버가 받았다고 확인한 바이트 수다.
class UploadProgress {
  const UploadProgress({
    required this.fileId,
    required this.sentBytes,
    required this.totalBytes,
    required this.state,
  });

  final String fileId;
  final int sentBytes;
  final int totalBytes;
  final UploadState state;

  @override
  bool operator ==(Object other) =>
      other is UploadProgress &&
      other.fileId == fileId &&
      other.sentBytes == sentBytes &&
      other.totalBytes == totalBytes &&
      other.state == state;

  @override
  int get hashCode => Object.hash(fileId, sentBytes, totalBytes, state);

  @override
  String toString() =>
      'UploadProgress($fileId, $sentBytes/$totalBytes, $state)';
}

/// 초안 파일을 이어 올리는 포트. 구현은 TUS로 6MB씩 올리고, 연결이 끊기면 [UploadState.paused]를 내보낸 뒤 돌아오면
/// 마지막으로 받은 위치부터 잇고, 앱을 다시 켜도 기기에 저장한 올리기 주소로 잇는다.
abstract class DraftUploader {
  /// [localFilePath]의 파일을 [target]으로 올린다. 끝나면([UploadState.done]) 또는 되돌릴 수 없게 실패하면
  /// ([UploadState.failed]) 스트림이 닫힌다. 같은 파일을 다시 부르면 저장한 위치부터 잇는다.
  Stream<UploadProgress> upload(UploadTarget target, String localFilePath);

  /// 올리기를 멈추고 저장한 올리기 주소를 버린다.
  Future<void> cancel(String fileId);
}

/// 기본값은 일부러 던진다. main.dart가 실제 구현으로, 테스트가 가짜로 바꿔 끼운다.
final draftUploaderProvider = Provider<DraftUploader>(
  (ref) => throw UnimplementedError('draftUploaderProvider must be overridden'),
);

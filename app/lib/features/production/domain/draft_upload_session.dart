// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 올리다 만 판본의 로컬 파일 위치. 앱을 껐다 켠 뒤 같은 파일로 이어 올리려고 판본 id마다 기기에 남긴다.
/// 토큰은 남기지 않는다(다시 받는다).
class DraftUploadSession {
  const DraftUploadSession({
    required this.version,
    required this.files,
    this.done = const {},
  });

  final int version;

  /// 파일 id → 기기 안의 경로.
  final Map<String, String> files;

  /// 끝까지 올린 파일 id. 이어 올릴 때 다시 올리지 않는다(저장소는 끝난 올리기 주소를 지운다).
  final Set<String> done;

  DraftUploadSession withDone(String fileId) => DraftUploadSession(
    version: version,
    files: files,
    done: {...done, fileId},
  );

  Map<String, Object> toJson() => {
    'version': version,
    'files': files,
    'done': done.toList(),
  };

  static DraftUploadSession? fromJson(Object? json) {
    if (json is! Map) return null;
    final version = json['version'];
    final files = json['files'];
    final done = json['done'];
    if (version is! int || files is! Map) return null;
    return DraftUploadSession(
      done: {if (done is List) ...done.whereType<String>()},
      version: version,
      files: {
        for (final e in files.entries)
          if (e.key is String && e.value is String)
            e.key as String: e.value as String,
      },
    );
  }
}

abstract class DraftUploadSessionStore {
  Future<DraftUploadSession?> read(String draftId);
  Future<void> write(String draftId, DraftUploadSession session);
  Future<void> clear(String draftId);
}

/// 기본값은 일부러 던진다. main.dart가 실제 저장소로, 테스트가 가짜로 바꿔 끼운다.
final draftUploadSessionStoreProvider = Provider<DraftUploadSessionStore>(
  (ref) => throw UnimplementedError(
    'draftUploadSessionStoreProvider must be overridden',
  ),
);

// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/network/resumable_upload_support.dart';
import '../domain/draft_upload_session.dart';

// 이어 올리기 공용 엔진(core/network)으로 옮긴 기록·연결 상태 타입을 초안 쪽 이름 그대로 다시 내보낸다.
export '../../../core/network/resumable_upload_support.dart'
    show
        ConnectivityMonitor,
        PlusConnectivityMonitor,
        UploadRecord,
        UploadRecordStore;

class SharedPreferencesUploadRecordStore implements UploadRecordStore {
  const SharedPreferencesUploadRecordStore();

  static String _key(String fileId) => 'draftUpload:$fileId';

  @override
  Future<UploadRecord?> read(String fileId) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key(fileId));
    if (raw == null) return null;
    try {
      return UploadRecord.fromJson(jsonDecode(raw));
    } on FormatException {
      return null;
    }
  }

  @override
  Future<void> write(String fileId, UploadRecord record) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key(fileId), jsonEncode(record.toJson()));
  }

  @override
  Future<void> clear(String fileId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_key(fileId));
  }
}

class SharedPreferencesDraftUploadSessionStore
    implements DraftUploadSessionStore {
  const SharedPreferencesDraftUploadSessionStore();

  static String _key(String draftId) => 'draftUploadSession:$draftId';

  @override
  Future<DraftUploadSession?> read(String draftId) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key(draftId));
    if (raw == null) return null;
    try {
      return DraftUploadSession.fromJson(jsonDecode(raw));
    } on FormatException {
      return null;
    }
  }

  @override
  Future<void> write(String draftId, DraftUploadSession session) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key(draftId), jsonEncode(session.toJson()));
  }

  @override
  Future<void> clear(String draftId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_key(draftId));
  }
}

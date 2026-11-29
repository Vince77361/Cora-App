// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'dart:convert';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../domain/draft_upload_session.dart';

/// 올리던 파일 하나의 기록. 앱을 껐다 켜도 [url]로 이어 올리려고 기기에 남긴다. 토큰은 남기지 않는다.
class UploadRecord {
  const UploadRecord({
    required this.url,
    required this.totalBytes,
    required this.offset,
  });

  /// 서버가 올리기를 만들 때 준 주소(TUS `Location`).
  final String url;
  final int totalBytes;

  /// 마지막으로 서버가 받았다고 확인한 위치.
  final int offset;

  Map<String, Object> toJson() => {
    'url': url,
    'total': totalBytes,
    'offset': offset,
  };

  static UploadRecord? fromJson(Object? json) {
    if (json is! Map) return null;
    final url = json['url'];
    final total = json['total'];
    final offset = json['offset'];
    if (url is! String || total is! int || offset is! int) return null;
    return UploadRecord(url: url, totalBytes: total, offset: offset);
  }
}

/// 파일 id마다 올리기 기록을 기기에 두는 포트.
abstract class UploadRecordStore {
  Future<UploadRecord?> read(String fileId);
  Future<void> write(String fileId, UploadRecord record);
  Future<void> clear(String fileId);
}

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

/// 연결이 되어 있는지와 바뀌는 순간을 알려 주는 포트. 화면이 `connectivity_plus`를 직접 쓰지 않게 한다.
abstract class ConnectivityMonitor {
  /// 지금 연결이 있는가. 연결이 있어도 인터넷이 안 될 수 있어 요청 실패가 최종 판단이다.
  Future<bool> isOnline();

  /// 연결이 생기거나 사라질 때 현재 상태(`true` 연결)를 내보낸다.
  Stream<bool> get changes;
}

class PlusConnectivityMonitor implements ConnectivityMonitor {
  PlusConnectivityMonitor([Connectivity? connectivity])
    : _connectivity = connectivity ?? Connectivity();

  final Connectivity _connectivity;

  static bool _online(List<ConnectivityResult> results) =>
      results.any((r) => r != ConnectivityResult.none);

  @override
  Future<bool> isOnline() async =>
      _online(await _connectivity.checkConnectivity());

  @override
  Stream<bool> get changes =>
      _connectivity.onConnectivityChanged.map(_online).distinct();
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

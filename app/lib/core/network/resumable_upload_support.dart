import 'package:connectivity_plus/connectivity_plus.dart';

/// 올리던 파일 하나의 기록. 앱을 껐다 켜도 [url]로 이어 올리려고 기기에 남길 수 있다. 토큰은 남기지 않는다.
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

/// 올리기 이름([key])마다 올리기 기록을 두는 포트.
abstract class UploadRecordStore {
  Future<UploadRecord?> read(String key);
  Future<void> write(String key, UploadRecord record);
  Future<void> clear(String key);
}

/// 기록을 메모리에만 둔다. 화면을 나가면 올리기를 취소하는 대표 게시물 영상처럼, 앱을 껐다 켠 뒤 이을 일이 없는 올리기용이다
/// (같은 올리기 안에서 연결이 끊겼다 돌아오는 경우에는 이 기록으로 이어 올린다).
class MemoryUploadRecordStore implements UploadRecordStore {
  final _records = <String, UploadRecord>{};

  @override
  Future<UploadRecord?> read(String key) async => _records[key];

  @override
  Future<void> write(String key, UploadRecord record) async =>
      _records[key] = record;

  @override
  Future<void> clear(String key) async => _records.remove(key);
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

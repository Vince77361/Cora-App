import 'package:cora/features/instagram_connect/data/connect_url_launcher.dart';

/// 손으로 쓴 가짜 주소 실행기. 브라우저를 띄우지 않고 열려던 주소만 모은다.
class FakeConnectUrlLauncher implements ConnectUrlLauncher {
  final opened = <String>[];

  /// 설정하면 주소를 열 때 이 오류를 던진다.
  Object? error;

  @override
  Future<void> open(String url) async {
    final e = error;
    if (e != null) throw e;
    opened.add(url);
  }
}

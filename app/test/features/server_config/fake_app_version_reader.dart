import 'package:cora/features/server_config/domain/app_version_reader.dart';

/// 손으로 쓴 가짜 앱 버전 읽기. [version]을 돌려주고, [fail]이면 던진다.
class FakeAppVersionReader implements AppVersionReader {
  FakeAppVersionReader([this.version = '1.0.0']);

  String version;
  bool fail = false;

  @override
  Future<String> current() async {
    if (fail) throw StateError('버전을 읽지 못했어요.');
    return version;
  }
}

import 'package:package_info_plus/package_info_plus.dart';

import '../domain/app_version_reader.dart';

/// 설치된 앱의 버전을 플랫폼에서 읽는다(iOS `CFBundleShortVersionString`, Android `versionName`).
/// 빌드 번호는 `buildNumber`에 따로 있고 여기서는 쓰지 않는다.
class PackageInfoAppVersionReader implements AppVersionReader {
  const PackageInfoAppVersionReader();

  @override
  Future<String> current() async => (await PackageInfo.fromPlatform()).version;
}

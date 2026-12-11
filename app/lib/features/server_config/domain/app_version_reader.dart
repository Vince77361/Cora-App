import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 지금 실행 중인 앱의 버전(`pubspec.yaml`의 `version`에서 빌드 번호를 뺀 `x.y.z`)을 읽는 포트.
abstract class AppVersionReader {
  Future<String> current();
}

/// 기본값은 일부러 던진다. main.dart가 실제 구현으로, 테스트가 가짜로 바꿔 끼운다.
final appVersionReaderProvider = Provider<AppVersionReader>(
  (ref) =>
      throw UnimplementedError('appVersionReaderProvider must be overridden'),
);

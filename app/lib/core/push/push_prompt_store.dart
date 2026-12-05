import 'package:shared_preferences/shared_preferences.dart';

/// 기기 권한 창을 어느 순간에 띄웠는지 기억한다. 앱 생애에 한 번만 띄우려고, 앱을 껐다 켜도 남아야 한다.
///
/// 앱을 지우면 함께 지워지는 저장소(`shared_preferences`)에 둔다. 앱을 다시 깔면 기기 권한도 다시 물을 수 있다.
abstract class PushPromptStore {
  /// 권한 창을 띄운 순간의 이름. 아직 안 띄웠으면 null.
  Future<String?> askedAt();

  Future<void> markAsked(String moment);
}

class InMemoryPushPromptStore implements PushPromptStore {
  String? _moment;

  @override
  Future<String?> askedAt() async => _moment;

  @override
  Future<void> markAsked(String moment) async => _moment = moment;
}

class SharedPreferencesPushPromptStore implements PushPromptStore {
  const SharedPreferencesPushPromptStore();

  static const _key = 'cora.pushPermissionAskedAt';

  @override
  Future<String?> askedAt() async =>
      (await SharedPreferences.getInstance()).getString(_key);

  @override
  Future<void> markAsked(String moment) async {
    await (await SharedPreferences.getInstance()).setString(_key, moment);
  }
}

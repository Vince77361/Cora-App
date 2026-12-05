import 'dart:async';

import 'push_messaging.dart';

/// 푸시 SDK가 붙기 전의 자리를 지키는 가짜 구현. 앱을 지금 조립하는 곳(main.dart)이 쓰고, 테스트가 손으로 움직인다.
///
/// 기본은 아무 일도 하지 않는다: 토큰이 없고, 권한 창은 허용으로 답하고, 눌린 알림이 없다. 그래서 실제 푸시
/// 구현을 끼우기 전까지 앱의 동작은 바뀌지 않는다.
class FakePushMessaging implements PushMessaging {
  FakePushMessaging({
    this.currentToken,
    this.permissionGranted = true,
    this._initial,
    this.platform = PushPlatform.ios,
  });

  @override
  final PushPlatform platform;

  /// 지금 기기가 가진 토큰. null이면 아직 없는 것이다.
  String? currentToken;

  /// 권한 창에서 사용자가 고를 답.
  bool permissionGranted;

  PushTap? _initial;
  final _refreshes = StreamController<String>.broadcast();
  final _taps = StreamController<PushTap>.broadcast();

  /// 권한 창을 띄운 횟수.
  int permissionRequests = 0;

  @override
  Future<String?> token() async => currentToken;

  @override
  Stream<String> get tokenRefreshes => _refreshes.stream;

  @override
  Future<bool> requestPermission() async {
    permissionRequests++;
    return permissionGranted;
  }

  @override
  Future<PushTap?> initialTap() async {
    final tap = _initial;
    _initial = null;
    return tap;
  }

  @override
  Stream<PushTap> get taps => _taps.stream;

  /// 푸시 서비스가 새 토큰을 준 것을 흉내 낸다.
  void refreshToken(String token) {
    currentToken = token;
    _refreshes.add(token);
  }

  /// 앱이 켜진 상태에서 알림을 누른 것을 흉내 낸다.
  void tap(PushTap tap) => _taps.add(tap);
}

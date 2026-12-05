import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'device_repository.dart';
import 'push_providers.dart';
import 'push_messaging.dart';

/// 이 기기의 푸시 토큰을 서버에 올리고 내린다. 로그인 뒤와 토큰이 바뀔 때 올리고, 로그아웃 직전에 내린다.
///
/// 어떤 실패도 던지지 않는다. 푸시를 못 받는 것이 로그인과 로그아웃을 막으면 안 된다. 토큰 원문은 로그에 남기지 않는다.
class PushTokenRegistrar {
  PushTokenRegistrar({
    required this._messaging,
    required this._devices,
    this.unregisterTimeout = const Duration(seconds: 3),
  });

  final PushMessaging _messaging;

  /// 저장소는 쓰는 순간에 받아 온다. 토큰이 없는 동안(권한 전, 가짜 구현)에는 저장소를 만들지도 않는다.
  final DeviceRepository Function() _devices;

  /// 로그아웃 직전의 등록 해제를 기다려 줄 시간. 느린 연결이 로그아웃을 붙들지 않게 한다.
  final Duration unregisterTimeout;

  /// 마지막으로 서버에 올린 토큰. 로그아웃 때 이 값을 내린다.
  String? _registered;

  /// 기기가 가진 지금 토큰을 읽어 올린다. 토큰이 없으면(권한 전) 아무것도 하지 않는다.
  Future<void> sync() async {
    final String? token;
    try {
      token = await _messaging.token();
    } catch (error) {
      _log('토큰 읽기 실패', error);
      return;
    }
    if (token == null || token.isEmpty) return;
    await register(token);
  }

  /// [token]을 지금 로그인한 사용자 것으로 올린다.
  Future<void> register(String token) async {
    try {
      await _devices().register(token, _messaging.platform);
      _registered = token;
    } catch (error) {
      _log('기기 등록 실패', error);
    }
  }

  /// 로그아웃 직전에 부른다. 이 기기의 토큰 등록을 푼다. 실패하거나 늦어도 끝까지 돌아와 로그아웃이 이어지게 한다.
  Future<void> unregister() async {
    try {
      final token = _registered ?? await _messaging.token();
      if (token == null || token.isEmpty) return;
      _registered = null;
      await _devices().unregister(token).timeout(unregisterTimeout);
    } catch (error) {
      _log('기기 등록 해제 실패', error);
    }
  }

  static void _log(String what, Object error) {
    if (kDebugMode) debugPrint('[push] $what: ${error.runtimeType}');
  }
}

final pushTokenRegistrarProvider = Provider<PushTokenRegistrar>(
  (ref) => PushTokenRegistrar(
    messaging: ref.watch(pushMessagingProvider),
    devices: () => ref.read(deviceRepositoryProvider),
  ),
);

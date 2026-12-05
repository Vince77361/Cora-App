import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'push_messaging.dart';
import 'push_prompt_store.dart';
import 'push_providers.dart';
import 'push_token_registrar.dart';

/// 기기 알림 권한을 물어볼 만한 순간. 앱을 처음 켠 때에는 묻지 않는다: 알림이 왜 필요한지 사용자가 아직 모른다.
enum PushAskMoment {
  /// 광고주가 가게를 공개한 직후. 곧 지원이 오기 시작한다.
  storePublished,

  /// 크리에이터가 처음 지원한 직후. 답이 오면 알려 준다.
  firstApplication,
}

/// 기기 권한 창을 앱 생애에 한 번만 띄운다. 거절해도 다시 묻지 않는다(다시 켜는 곳은 기기 설정이다).
class PushPermissionPrompter {
  PushPermissionPrompter({
    required this._messaging,
    required this._store,
    required this._registrar,
  });

  final PushMessaging _messaging;
  final PushPromptStore _store;
  final PushTokenRegistrar _registrar;

  /// [moment]에 권한 창을 띄운다. 이미 띄운 적이 있으면 아무것도 하지 않는다. 허용하면 그 자리에서 토큰을 올린다.
  /// 어떤 실패도 던지지 않는다: 푸시 권한이 가게 공개나 지원의 결과를 바꾸면 안 된다.
  Future<void> askAt(PushAskMoment moment) async {
    try {
      if (await _store.askedAt() != null) return;
      // 창을 띄우기 전에 표시한다. 창이 떠 있는 동안 다른 순간이 와도 두 번 묻지 않는다.
      await _store.markAsked(moment.name);
      if (await _messaging.requestPermission()) await _registrar.sync();
    } catch (error) {
      if (kDebugMode) debugPrint('[push] 권한 요청 실패: ${error.runtimeType}');
    }
  }
}

final pushPermissionPrompterProvider = Provider<PushPermissionPrompter>(
  (ref) => PushPermissionPrompter(
    messaging: ref.watch(pushMessagingProvider),
    store: ref.watch(pushPromptStoreProvider),
    registrar: ref.watch(pushTokenRegistrarProvider),
  ),
);

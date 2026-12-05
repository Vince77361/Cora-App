import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'push_providers.dart';
import 'push_tap_handler.dart';
import 'push_token_registrar.dart';

/// 푸시를 받을 준비가 된 사용자의 ID. 로그인했고 약관 동의까지 마쳤을 때만 값이 있다.
/// 서버는 동의 전의 기기 등록을 403으로 막으므로, 동의를 마친 순간에 다시 등록하도록 이 값을 따라간다.
final pushReadyUserIdProvider = Provider<String?>((ref) {
  final me = ref.watch(meViewModelProvider).value;
  if (me == null || me.consentRequired) return null;
  return me.id;
});

/// 푸시를 앱 생애에 붙인다: 준비된 사용자가 생기면 토큰을 올리고, 토큰이 바뀌면 다시 올리고, 알림을 눌러 열린 것을 이동으로 바꾼다.
/// 앱의 뿌리(`CoraApp`)가 지켜 본다. 로그아웃 직전의 등록 해제는 인증 저장소를 감싼 쪽이 맡는다(main.dart).
final pushLifecycleProvider = Provider<void>((ref) {
  final messaging = ref.watch(pushMessagingProvider);
  final registrar = ref.watch(pushTokenRegistrarProvider);
  final handler = ref.watch(pushTapHandlerProvider);

  ref.listen<String?>(pushReadyUserIdProvider, (_, next) {
    if (next != null) unawaited(registrar.sync());
  }, fireImmediately: true);

  final refreshes = messaging.tokenRefreshes.listen((token) {
    if (ref.read(pushReadyUserIdProvider) != null) {
      unawaited(registrar.register(token));
    }
  });
  final taps = messaging.taps.listen((tap) => unawaited(handler.open(tap)));
  unawaited(
    messaging.initialTap().then((tap) {
      if (tap != null && ref.mounted) unawaited(handler.open(tap));
    }),
  );
  ref.onDispose(() {
    unawaited(refreshes.cancel());
    unawaited(taps.cancel());
  });
});

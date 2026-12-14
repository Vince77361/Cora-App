import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/accounts/account_providers.dart';
import 'core/l10n/cora_locale.dart';
import 'core/navigation/app_router.dart';
import 'core/push/push_lifecycle.dart';
import 'core/theme/cora_theme.dart';
import 'features/chat/domain/realtime_lifecycle.dart';
import 'features/instagram_connect/presentation/viewmodels/sns_callback_inbox.dart';
import 'features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'features/server_config/presentation/viewmodels/server_config_recovery.dart';

/// 앱의 뿌리. 화면은 [appRouterProvider]가 로그인 상태를 보고 고른다.
class CoraApp extends ConsumerStatefulWidget {
  const CoraApp({super.key});

  @override
  ConsumerState<CoraApp> createState() => _CoraAppState();
}

class _CoraAppState extends ConsumerState<CoraApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// 앱이 다시 앞으로 오면, 오래 떠나 있었을 때만 내 정보를 다시 읽는다. 그 사이 약관 버전이
  /// 올랐다면 라우터가 동의 화면으로 보낸다.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    unawaited(ref.read(meViewModelProvider.notifier).reloadIfStale());
    // 서버 설정을 읽지 못한 채였다면 다시 읽는다(최소 앱 버전을 모른 채 계속 쓰지 않게).
    ref.read(serverConfigRecoveryProvider).retryIfFailed();
  }

  @override
  Widget build(BuildContext context) {
    // 지금 세션을 저장된 계정 목록에 최신으로 둔다(토큰 갱신, 역할 변경 때마다).
    ref.watch(accountSyncProvider);
    // 로그인 세션이 있는 동안 실시간 연결을 유지한다.
    ref.watch(realtimeLifecycleProvider);
    // 푸시 토큰 등록과 알림 탭 이동. 푸시 구현이 가짜인 동안에는 아무 일도 하지 않는다.
    ref.watch(pushLifecycleProvider);
    // 인스타그램 승인을 마치고 돌아오는 딥링크를 받아 연결 화면에 건넨다.
    ref.watch(snsCallbackListenerProvider);
    return MaterialApp.router(
      title: 'Cora',
      locale: coraLocale,
      supportedLocales: coraSupportedLocales,
      localizationsDelegates: coraLocalizationsDelegates,
      theme: coraLightTheme,
      darkTheme: coraDarkTheme,
      themeMode: ThemeMode.system,
      routerConfig: ref.watch(appRouterProvider),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/l10n/cora_locale.dart';
import 'core/navigation/app_router.dart';
import 'core/push/push_lifecycle.dart';
import 'core/theme/cora_theme.dart';
import 'features/chat/domain/realtime_lifecycle.dart';

/// 앱의 뿌리. 화면은 [appRouterProvider]가 로그인 상태를 보고 고른다.
class CoraApp extends ConsumerWidget {
  const CoraApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // 로그인 세션이 있는 동안 실시간 연결을 유지한다.
    ref.watch(realtimeLifecycleProvider);
    // 푸시 토큰 등록과 알림 탭 이동. 푸시 구현이 가짜인 동안에는 아무 일도 하지 않는다.
    ref.watch(pushLifecycleProvider);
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

import 'package:flutter/foundation.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

import '../config/app_config.dart';
import 'error_reporter.dart';
import 'sentry_scrub.dart';

// 앱의 오류 추적(Sentry) 시작과 옵션. 두 가지 길 중 SDK 자체 통합을 골랐다:
// SDK의 FlutterError·PlatformDispatcher 통합(전역 핸들러에 이어 붙고 원래 핸들러도 부른다)이 오류를 잡고,
// 나가기 직전에 beforeSend/beforeBreadcrumb가 [scrubSentryEvent]·[scrubSentryBreadcrumb]로 거른다.
// 이유: ① 이벤트가 Flutter 오류 정보(라이브러리, 처리 여부)와 함께 제대로 묶여 나간다(우리 sink로 문자열만 넘기면 잃는다).
// ② 우리 installErrorReporting까지 같이 달면 같은 오류가 두 번 간다. 그래서 SDK가 켜진 빌드에서는 달지 않고,
// 꺼진 빌드(개발·DSN 없음)에서만 기존 installErrorReporting(아무것도 안 보냄)을 단다.
// SDK가 잡은 이벤트가 거름을 지나는지는 sentry_scrub_test가 beforeSend를 직접 불러 확인한다.

/// 운영 환경 설정이고, 릴리스 빌드이고, DSN이 있을 때만 켠다. 개발·프로필·디버그 빌드는 보내지 않는다.
bool shouldInitSentry(AppConfig config, {required bool isReleaseMode}) =>
    isReleaseMode && !config.isDev && config.sentryDsn.isNotEmpty;

/// SDK 옵션. 개인정보 수집과 성능 추적, 화면 사진, 터치·print 이동 경로를 모두 끈다.
void applySentryOptions(SentryFlutterOptions options, AppConfig config) {
  options
    ..dsn = config.sentryDsn
    ..environment = config.env.name
    ..sendDefaultPii = false
    // tracesSampleRate·tracesSampler는 적지 않는다(null이면 성능 추적이 꺼진 상태).
    ..enableAutoPerformanceTracing = false
    ..enableUserInteractionTracing = false
    ..enableFramesTracking = false
    ..attachScreenshot = false
    ..attachViewHierarchy = false
    // 터치한 위젯의 글자와 print 출력이 이동 경로에 쌓이면 사용자가 입력한 값이 섞일 수 있다.
    ..enableUserInteractionBreadcrumbs = false
    ..enablePrintBreadcrumbs = false;
  // 클로저는 캐스케이드(..) 밖에서 단다. `..a = (x) => f(x) ..b = …`는 클로저 본문 뒤로 이어 읽힌다.
  options.beforeSend = (event, hint) => scrubSentryEvent(event);
  options.beforeBreadcrumb = (breadcrumb, hint) =>
      scrubSentryBreadcrumb(breadcrumb);
}

/// main이 가장 먼저 부른다. SDK를 시작하다 실패해도(네이티브 초기화 등) 앱은 그대로 뜬다.
/// [init]은 시험이 가짜를 넣는 자리다.
Future<void> setUpErrorReporting(
  AppConfig config, {
  bool isReleaseMode = kReleaseMode,
  Future<void> Function(FlutterOptionsConfiguration configure)? init,
}) async {
  if (shouldInitSentry(config, isReleaseMode: isReleaseMode)) {
    try {
      await (init ?? SentryFlutter.init)(
        (options) => applySentryOptions(options, config),
      );
      return;
    } catch (_) {
      // 오류 추적을 못 켜도 앱은 떠야 한다. 아래에서 아무것도 안 보내는 상태로 이어간다.
    }
  }
  installErrorReporting(createErrorReporter(config));
}

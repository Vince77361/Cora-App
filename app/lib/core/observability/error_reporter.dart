import 'package:flutter/foundation.dart';

import '../config/app_config.dart';

// 앱의 오류를 Sentry(소유자 결정 8)로 모으되 전화번호와 토큰이 실리지 않게 하는 얇은 층.
// sentry_flutter는 아직 설치하지 않았다(R24). 그래서 SDK 없이 되는 것만 만든다:
// 보고 창구([ErrorReporter]), 아무것도 안 하는 구현, 글을 거르는 [scrubBreadcrumb],
// 거른 글만 SDK 쪽([ErrorSink])으로 넘기는 [ScrubbingErrorReporter], 전역 오류 연결.

/// 오류를 한곳으로 보내는 창구. 구현은 던지지 않아야 한다(보고 때문에 앱이 또 죽으면 안 된다).
abstract class ErrorReporter {
  void report(
    Object error,
    StackTrace? stack, {
    Map<String, String> context = const {},
  });
}

/// 개발 빌드와 DSN이 없는 빌드가 쓰는 구현. 아무것도 보내지 않는다.
class NoopErrorReporter implements ErrorReporter {
  const NoopErrorReporter();

  @override
  void report(
    Object error,
    StackTrace? stack, {
    Map<String, String> context = const {},
  }) {}
}

/// 이미 거른 글을 받아 실제로 보내는 쪽(나중에 Sentry의 captureException을 감싼다).
typedef ErrorSink =
    void Function(String message, String? stack, Map<String, String> context);

// 브리프의 두 꼴은 그대로 둔다: 휴대폰 `01\d{8,9}`, 국제번호 `+82\d+`, 토큰 `eyJ…`.
// 숫자 앞뒤를 따지지 않는 것은 일부러다: 더 긴 숫자열 안의 번호를 놓치는 것보다 조금 더 가리는 쪽이 안전하다.
final RegExp _phone = RegExp(r'01\d{8,9}');
final RegExp _phoneIntl = RegExp(r'\+82\d+');
final RegExp _jwt = RegExp(r'eyJ[\w-]+(?:\.[\w-]*)*');
// 하이픈·공백으로 끊어 쓴 번호(010-0000-0000, 010 0000 0000, +82 10-0000-0000). 브리프 꼴 뒤에 돌린다.
final RegExp _phoneSeparated = RegExp(r'01[016789][-\s]\d{3,4}[-\s]\d{4}');
final RegExp _phoneIntlSeparated = RegExp(
  r'\+82[-\s]?(?:\(0\))?0?1[016789][-\s]?\d{3,4}[-\s]?\d{4}',
);
// 이메일과 `Bearer …` 헤더 값. 이동 경로·오류 글에 요청 주소나 헤더가 그대로 섞여 들어올 수 있다.
final RegExp _email = RegExp(
  r'[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}',
);
final RegExp _bearer = RegExp(
  r'\bBearer\s+[\w.~+/=-]{8,}',
  caseSensitive: false,
);

/// 이동 경로·오류 글에서 전화번호, 이메일, 토큰을 가린다. 어떤 글이 개인정보인지 가려내려 하지 않고 꼴만 본다.
String scrubBreadcrumb(String text) {
  return text
      .replaceAll(_jwt, '[token]')
      .replaceAll(_bearer, '[token]')
      .replaceAll(_email, '[email]')
      .replaceAll(_phoneIntl, '[phone]')
      .replaceAll(_phone, '[phone]')
      .replaceAll(_phoneIntlSeparated, '[phone]')
      .replaceAll(_phoneSeparated, '[phone]');
}

/// 메시지·스택·문맥을 [scrubBreadcrumb]로 거른 뒤에만 [ErrorSink]로 넘긴다. SDK가 던져도 삼킨다.
class ScrubbingErrorReporter implements ErrorReporter {
  const ScrubbingErrorReporter(this._sink);

  final ErrorSink _sink;

  @override
  void report(
    Object error,
    StackTrace? stack, {
    Map<String, String> context = const {},
  }) {
    try {
      _sink(
        scrubBreadcrumb(error.toString()),
        stack == null ? null : scrubBreadcrumb(stack.toString()),
        {
          for (final entry in context.entries)
            entry.key: scrubBreadcrumb(entry.value),
        },
      );
    } catch (_) {
      // 보고가 실패해도 원래 오류 처리(콘솔 출력, 화면)를 방해하지 않는다.
    }
  }
}

/// 개발 빌드이거나 DSN이 비었거나 보낼 쪽([sink])이 없으면 아무것도 안 하는 구현을 준다.
/// Sentry를 붙일 때는 main이 sink만 넘기면 된다(SDK 초기화는 그쪽에서).
ErrorReporter createErrorReporter(AppConfig config, {ErrorSink? sink}) {
  if (config.isDev || config.sentryDsn.isEmpty || sink == null) {
    return const NoopErrorReporter();
  }
  return ScrubbingErrorReporter(sink);
}

/// 프레임워크 오류와 비동기 오류를 [reporter]로도 보낸다. 기존 동작은 그대로다:
/// 앞서 붙어 있던 `FlutterError.onError`를 계속 부르고, 비동기 오류는 처리하지 않은 것(false)으로 돌려
/// 플랫폼의 기본 처리(콘솔 출력, 종료 보고)를 그대로 따르게 한다.
void installErrorReporting(ErrorReporter reporter) {
  void safeReport(Object error, StackTrace? stack) {
    try {
      reporter.report(error, stack);
    } catch (_) {
      // 보고 실패가 오류 처리를 막지 않게 한다.
    }
  }

  final previous = FlutterError.onError;
  FlutterError.onError = (details) {
    previous?.call(details);
    safeReport(details.exception, details.stack);
  };
  final previousPlatform = PlatformDispatcher.instance.onError;
  PlatformDispatcher.instance.onError = (error, stack) {
    safeReport(error, stack);
    return previousPlatform?.call(error, stack) ?? false;
  };
}

import 'package:cora/core/config/app_config.dart';
import 'package:cora/core/observability/sentry_scrub.dart';
import 'package:cora/core/observability/sentry_setup.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

AppConfig _config(CoraEnv env, {String sentryDsn = ''}) => AppConfig(
  env: env,
  supabaseUrl: 'https://example.supabase.co',
  supabaseAnonKey: 'anon',
  apiBaseUrl: 'https://api.example.com',
  authAdapter: AuthAdapter.real,
  sentryDsn: sentryDsn,
);

const _dsn = 'https://publickey@o1.ingest.sentry.io/4500';

SentryEvent _dirtyEvent() {
  return SentryEvent(
    serverName: 'cora-phone',
    message: SentryMessage(
      'otp for 010-0000-0001 failed',
      template: 'otp for %s failed',
      params: ['01000000002'],
    ),
    exceptions: [
      SentryException(
        type: 'StateError',
        value: 'bad state: a@example.com eyJabc.def.ghi',
      ),
    ],
    request: SentryRequest(
      url: 'https://api.example.com/offers?phone=01000000003#frag',
      method: 'GET',
      queryString: 'phone=01000000003',
      cookies: 'sid=abc',
      data: {'phone': '01000000004'},
      headers: {
        'Authorization': 'Bearer abcdefgh12345678',
        'user-agent': 'cora/1.0',
        'X-Forwarded-For': '203.0.113.9',
      },
      env: {'REMOTE_ADDR': '203.0.113.9'},
    ),
    user: SentryUser(
      id: 'user-1',
      email: 'a@example.com',
      username: '홍길동',
      ipAddress: '203.0.113.9',
    ),
    // ignore: deprecated_member_use
    extra: {'phone': '01000000005'},
    breadcrumbs: [
      Breadcrumb(
        message: 'GET /me 010-0000-0006',
        type: 'http',
        data: {
          'url': 'https://api.example.com/me?token=abc&phone=01000000007',
          'method': 'GET',
          'status_code': 200,
          'http.query': 'token=abc',
        },
      ),
    ],
    contexts: Contexts(
      device: SentryDevice(name: "Vince's iPhone", model: 'iPhone15,2'),
    ),
  );
}

void main() {
  group('scrubSentryEvent', () {
    test('removes personal data and tokens from every part of an event', () {
      final out = scrubSentryEvent(_dirtyEvent());
      final json = out.toJson().toString();
      for (final secret in [
        '010-0000-0001',
        '01000000002',
        'a@example.com',
        'eyJabc',
        'phone=01000000003',
        '01000000004',
        'Bearer',
        'sid=abc',
        '203.0.113.9',
        '홍길동',
        '01000000005',
        '010-0000-0006',
        'token=abc',
        '01000000007',
        "Vince's iPhone",
        'cora-phone',
      ]) {
        expect(json, isNot(contains(secret)), reason: secret);
      }
      expect(out.user?.id, 'user-1');
      expect(out.request?.url, 'https://api.example.com/offers');
      expect(out.request?.headers, {'user-agent': 'cora/1.0'});
      expect(out.contexts.device?.model, 'iPhone15,2');
    });

    test('keeps the readable parts of the event', () {
      final out = scrubSentryEvent(_dirtyEvent());
      expect(out.exceptions?.single.type, 'StateError');
      expect(out.exceptions?.single.value, contains('bad state'));
      expect(out.message?.formatted, 'otp for [phone] failed');
      expect(out.request?.method, 'GET');
    });

    test('handles an event with nothing to scrub', () {
      final out = scrubSentryEvent(SentryEvent());
      expect(out.user, isNull);
      expect(out.request, isNull);
    });
  });

  group('scrubSentryBreadcrumb', () {
    test('strips query strings from HTTP breadcrumb URLs and masks values', () {
      final out = scrubSentryBreadcrumb(
        Breadcrumb(
          type: 'http',
          message: 'call a@example.com',
          data: {
            'url': 'https://api.example.com/me?token=abc&phone=01000000007',
            'status_code': 200,
            'nested': {'note': '010-0000-0008'},
          },
        ),
      )!;
      expect(out.message, 'call [email]');
      expect(out.data?['url'], 'https://api.example.com/me');
      expect(out.data?['status_code'], 200);
      expect((out.data?['nested'] as Map)['note'], '[phone]');
    });

    test('drops query-like breadcrumb keys entirely', () {
      final out = scrubSentryBreadcrumb(
        Breadcrumb(
          data: {'http.query': 'a=1', 'http.fragment': 'x', 'ok': '1'},
        ),
      )!;
      expect(out.data, {'ok': '1'});
    });
  });

  group('shouldInitSentry', () {
    test('only for release builds of a production config with a DSN', () {
      final prod = _config(CoraEnv.prod, sentryDsn: _dsn);
      expect(shouldInitSentry(prod, isReleaseMode: true), isTrue);
      expect(shouldInitSentry(prod, isReleaseMode: false), isFalse);
      expect(
        shouldInitSentry(
          _config(CoraEnv.dev, sentryDsn: _dsn),
          isReleaseMode: true,
        ),
        isFalse,
      );
      expect(
        shouldInitSentry(_config(CoraEnv.prod), isReleaseMode: true),
        isFalse,
      );
    });
  });

  group('applySentryOptions', () {
    test(
      'turns off personal data, tracing, interaction and print breadcrumbs',
      () {
        final options = SentryFlutterOptions();
        applySentryOptions(options, _config(CoraEnv.prod, sentryDsn: _dsn));
        expect(options.dsn, _dsn);
        expect(options.environment, 'prod');
        expect(options.sendDefaultPii, isFalse);
        expect(options.tracesSampleRate, isNull);
        expect(options.tracesSampler, isNull);
        expect(options.attachScreenshot, isFalse);
        expect(options.attachViewHierarchy, isFalse);
        expect(options.enableAutoPerformanceTracing, isFalse);
        expect(options.enableUserInteractionBreadcrumbs, isFalse);
        expect(options.enablePrintBreadcrumbs, isFalse);
      },
    );

    test('routes events and breadcrumbs through the scrub functions', () async {
      final options = SentryFlutterOptions();
      applySentryOptions(options, _config(CoraEnv.prod, sentryDsn: _dsn));
      final event = await options.beforeSend!(_dirtyEvent(), Hint());
      expect(event!.toJson().toString(), isNot(contains('a@example.com')));
      final crumb = options.beforeBreadcrumb!(
        Breadcrumb(message: '010-0000-0009'),
        Hint(),
      );
      expect(crumb!.message, '[phone]');
    });
  });

  group('setUpErrorReporting', () {
    late FlutterExceptionHandler? savedFlutter;
    late ErrorCallback? savedPlatform;
    setUp(() {
      savedFlutter = FlutterError.onError;
      savedPlatform = PlatformDispatcher.instance.onError;
    });
    tearDown(() {
      FlutterError.onError = savedFlutter;
      PlatformDispatcher.instance.onError = savedPlatform;
    });

    test(
      'starts the SDK and leaves its own error handlers alone in a release build with a DSN',
      () async {
        var inits = 0;
        final before = FlutterError.onError;
        await setUpErrorReporting(
          _config(CoraEnv.prod, sentryDsn: _dsn),
          isReleaseMode: true,
          init: (configure) async => inits++,
        );
        expect(inits, 1);
        // SDK 자체 통합이 오류를 잡으므로 우리 installErrorReporting을 겹쳐 달지 않는다(이중 보고 방지).
        expect(identical(FlutterError.onError, before), isTrue);
      },
    );

    test(
      'never starts the SDK in development builds or without a DSN',
      () async {
        var inits = 0;
        Future<void> init(FlutterOptionsConfiguration c) async => inits++;
        await setUpErrorReporting(
          _config(CoraEnv.dev, sentryDsn: _dsn),
          isReleaseMode: true,
          init: init,
        );
        await setUpErrorReporting(
          _config(CoraEnv.prod),
          isReleaseMode: true,
          init: init,
        );
        await setUpErrorReporting(
          _config(CoraEnv.prod, sentryDsn: _dsn),
          isReleaseMode: false,
          init: init,
        );
        expect(inits, 0);
      },
    );

    test('keeps the app starting when the SDK fails to start', () async {
      await expectLater(
        setUpErrorReporting(
          _config(CoraEnv.prod, sentryDsn: _dsn),
          isReleaseMode: true,
          init: (configure) async => throw StateError('native init failed'),
        ),
        completes,
      );
    });
  });
}

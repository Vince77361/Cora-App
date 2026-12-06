import 'dart:ui';

import 'package:cora/core/config/app_config.dart';
import 'package:cora/core/observability/error_reporter.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeSink {
  final List<({String message, String? stack, Map<String, String> context})>
  received = [];
  bool throws = false;

  void call(String message, String? stack, Map<String, String> context) {
    if (throws) throw StateError('sdk down');
    received.add((message: message, stack: stack, context: context));
  }
}

class _RecordingReporter implements ErrorReporter {
  final List<Object> errors = [];

  @override
  void report(
    Object error,
    StackTrace? stack, {
    Map<String, String> context = const {},
  }) => errors.add(error);
}

AppConfig _config(CoraEnv env, {String sentryDsn = ''}) => AppConfig(
  env: env,
  supabaseUrl: 'https://example.supabase.co',
  supabaseAnonKey: 'anon',
  apiBaseUrl: 'https://api.example.com',
  authAdapter: AuthAdapter.real,
  sentryDsn: sentryDsn,
);

void main() {
  group('scrubBreadcrumb', () {
    test('replaces phone numbers and tokens in breadcrumbs', () {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl';
      final out = scrubBreadcrumb(
        'POST /otp 01000000001 and +821000000002 with Bearer $jwt',
      );
      expect(out, contains('[phone]'));
      expect(out, contains('[token]'));
      expect(out, isNot(contains('01000000001')));
      expect(out, isNot(contains('+821000000002')));
      expect(out, isNot(contains('eyJ')));
      expect(
        scrubBreadcrumb('01000000001 / +821000000002 / eyJabc.def.ghi'),
        '[phone] / [phone] / [token]',
      );
    });

    test('replaces phone numbers written with hyphens or spaces', () {
      expect(scrubBreadcrumb('call 010-0000-0003 now'), 'call [phone] now');
      expect(scrubBreadcrumb('call 010 0000 0004 now'), 'call [phone] now');
      expect(scrubBreadcrumb('call 011-000-0005'), 'call [phone]');
      expect(scrubBreadcrumb('+82 10-0000-0006'), '[phone]');
    });

    test('masks emails and bearer values', () {
      expect(
        scrubBreadcrumb(
          'mail a.b+c@example.co.kr sent, Authorization: Bearer abcdefgh12345678',
        ),
        'mail [email] sent, Authorization: [token]',
      );
    });

    test('leaves text without phone numbers or tokens unchanged', () {
      expect(
        scrubBreadcrumb('GET /offers?page=2 200'),
        'GET /offers?page=2 200',
      );
      expect(scrubBreadcrumb(''), '');
    });
  });

  group('ScrubbingErrorReporter', () {
    test(
      'scrubs the message, stack and context before handing them to the sink',
      () {
        final sink = _FakeSink();
        ScrubbingErrorReporter(sink.call).report(
          StateError('failed for 010-0000-0007'),
          StackTrace.fromString('#0 send (eyJabc.def.ghi)'),
          context: {'screen': '/otp?phone=01000000008'},
        );
        expect(sink.received, hasLength(1));
        final got = sink.received.single;
        expect(got.message, contains('[phone]'));
        expect(got.stack, contains('[token]'));
        expect(got.context['screen'], contains('[phone]'));
        expect(got.message, isNot(contains('0000-0007')));
        expect(got.context['screen'], isNot(contains('01000000008')));
      },
    );

    test('never throws even if the sink fails', () {
      final sink = _FakeSink()..throws = true;
      expect(
        () => ScrubbingErrorReporter(sink.call).report(Exception('x'), null),
        returnsNormally,
      );
    });
  });

  group('createErrorReporter', () {
    test('is a no-op in development builds even with a DSN', () {
      final reporter = createErrorReporter(
        _config(CoraEnv.dev, sentryDsn: 'https://k@h.example/1'),
      );
      expect(reporter, isA<NoopErrorReporter>());
    });

    test('is a no-op when no sink is given even with a DSN', () {
      expect(
        createErrorReporter(
          _config(CoraEnv.prod, sentryDsn: 'https://k@h.example/1'),
        ),
        isA<NoopErrorReporter>(),
      );
    });

    test(
      'scrubs and forwards to the sink in a production build with a DSN',
      () {
        final sink = _FakeSink();
        final reporter = createErrorReporter(
          _config(CoraEnv.prod, sentryDsn: 'https://k@h.example/1'),
          sink: sink.call,
        );
        reporter.report(StateError('01000000009'), null);
        expect(sink.received.single.message, isNot(contains('01000000009')));
      },
    );

    test('is a no-op when no DSN is configured', () {
      expect(
        createErrorReporter(_config(CoraEnv.prod)),
        isA<NoopErrorReporter>(),
      );
    });
  });

  group('installErrorReporting', () {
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

    test('reports framework errors and still calls the previous handler', () {
      final seen = <Object>[];
      FlutterError.onError = (details) => seen.add(details.exception);
      final reporter = _RecordingReporter();
      installErrorReporting(reporter);

      FlutterError.onError!(FlutterErrorDetails(exception: StateError('a')));

      expect(reporter.errors, hasLength(1));
      expect(seen, hasLength(1));
    });

    test(
      'reports async errors and leaves them unhandled for the default path',
      () {
        PlatformDispatcher.instance.onError = null;
        final reporter = _RecordingReporter();
        installErrorReporting(reporter);

        final handled = PlatformDispatcher.instance.onError!(
          StateError('b'),
          StackTrace.empty,
        );

        expect(reporter.errors, hasLength(1));
        expect(handled, isFalse);
      },
    );

    test('a failing reporter does not break the previous handler', () {
      final seen = <Object>[];
      FlutterError.onError = (details) => seen.add(details.exception);
      installErrorReporting(
        ScrubbingErrorReporter((_, _, _) => throw StateError('down')),
      );
      FlutterError.onError!(FlutterErrorDetails(exception: StateError('c')));
      expect(seen, hasLength(1));
    });
  });
}

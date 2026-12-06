import 'package:sentry_flutter/sentry_flutter.dart';

import 'error_reporter.dart';

// Sentry로 나가는 이벤트와 이동 경로에서 개인정보와 토큰을 거르는 함수. SDK가 보내기 직전(beforeSend,
// beforeBreadcrumb)에 부르는 마지막 관문이라, SDK 자체 통합이 잡은 오류도 여기를 지난다.
// 어떤 값이 개인정보인지 가려내려 하지 않고 통째로 지우거나(요청 본문·쿼리·쿠키, extra, 서버 이름),
// 허용 목록만 남기고(헤더, contexts), 글은 [scrubBreadcrumb]로 가린다.

// 디버깅에 필요한 요청 헤더만 남긴다(서버 scrubEvent의 허용 목록과 같은 생각).
const _allowedHeaders = {
  'user-agent',
  'content-type',
  'content-length',
  'accept',
  'x-request-id',
};

// 기기(device)에는 이름이 실릴 수 있어 이름만 지우고 남기고, 문화(culture)·GPU 등은 쓸모가 적어 뺀다.
const _allowedContexts = {
  'device',
  'os',
  'app',
  'runtime',
  'runtimes',
  'trace',
};

// 주소 조각이나 쿼리를 따로 담는 키. 값에 사용자가 입력한 것이 들어간다.
const _queryKeys = {
  'http.query',
  'http.fragment',
  'query',
  'query_string',
  'fragment',
};

/// `?`나 `#` 뒤를 자른 주소. 쿼리에는 전화번호·토큰이 실리기 쉽다.
String stripUrlQuery(String url) {
  final cut = url.indexOf(RegExp(r'[?#]'));
  return cut == -1 ? url : url.substring(0, cut);
}

Object? _scrubValue(String key, Object? value) {
  if (value is String) {
    final isUrl = key.toLowerCase().endsWith('url');
    return scrubBreadcrumb(isUrl ? stripUrlQuery(value) : value);
  }
  if (value is Map) return _scrubMap(value);
  if (value is List) return [for (final item in value) _scrubValue(key, item)];
  return value;
}

Map<String, dynamic> _scrubMap(Map<dynamic, dynamic> data) {
  return {
    for (final entry in data.entries)
      if (!_queryKeys.contains('${entry.key}'.toLowerCase()))
        '${entry.key}': _scrubValue('${entry.key}', entry.value),
  };
}

/// 이동 경로 한 건을 거른다. 글과 값의 전화번호·이메일·토큰을 가리고, HTTP 주소의 쿼리를 자른다.
Breadcrumb? scrubSentryBreadcrumb(Breadcrumb? breadcrumb) {
  if (breadcrumb == null) return null;
  final message = breadcrumb.message;
  if (message != null) breadcrumb.message = scrubBreadcrumb(message);
  final data = breadcrumb.data;
  if (data != null) breadcrumb.data = _scrubMap(data);
  return breadcrumb;
}

/// 보내기 직전의 이벤트를 거른다(받은 이벤트를 고쳐서 돌려준다).
SentryEvent scrubSentryEvent(SentryEvent event) {
  // 서버 이름은 기기 이름이다. extra는 코드가 임의로 붙이는 자리라 통째로 지운다.
  event.serverName = null;
  // ignore: deprecated_member_use
  event.extra = null;

  final message = event.message;
  if (message != null) {
    event.message = SentryMessage(scrubBreadcrumb(message.formatted));
  }

  for (final exception in event.exceptions ?? const <SentryException>[]) {
    final value = exception.value;
    if (value != null) exception.value = scrubBreadcrumb(value);
  }

  for (final breadcrumb in event.breadcrumbs ?? const <Breadcrumb>[]) {
    scrubSentryBreadcrumb(breadcrumb);
  }

  final request = event.request;
  if (request != null) {
    final url = request.url;
    event.request = SentryRequest(
      url: url == null ? null : stripUrlQuery(url),
      method: request.method,
      headers: {
        for (final entry in request.headers.entries)
          if (_allowedHeaders.contains(entry.key.toLowerCase()))
            entry.key: entry.value,
      },
    );
  }

  // 사용자는 ID만 남긴다. 이메일·이름·IP는 지운다.
  final user = event.user;
  if (user != null) {
    event.user = user.id == null ? null : SentryUser(id: user.id);
  }

  final contexts = event.contexts;
  contexts.removeWhere((key, _) => !_allowedContexts.contains(key));
  contexts.device?.name = null;

  return event;
}

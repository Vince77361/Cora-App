import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_config_provider.dart';
import 'openable_link.dart';

/// 앱 안에서 크리에이터의 블로그를 여는 포트. iOS는 앱 위에 뜨는 사파리 화면(왼쪽 위 `완료`로 돌아온다)이고
/// Android는 Custom Tabs다. 열 수 없으면 false.
///
/// 바깥 브라우저로 여는 `ExternalLinkLauncher`와 목적이 달라(증빙 링크는 바깥 앱, 블로그는 앱 안) 합치지 않는다.
abstract class InAppBrowser {
  Future<bool> open(Uri url);
}

/// `url_launcher`의 `LaunchMode.inAppBrowserView`로 연다. 화면에 끼워 넣는 웹뷰가 아니므로 새 패키지가 필요 없다.
///
/// 크리에이터가 적은 블로그와 약관 문서만 열 수 있게 [allowedBlogUrl]이나 [allowedLegalUrl]을 통과한 주소가
/// 아니면 열어 보지도 않고 false를 돌려준다.
class UrlLauncherInAppBrowser implements InAppBrowser {
  /// [launch]는 시험이 끼워 넣는 자리다. 비우면 실제로 연다. [legalUrl]은 앱 설정의 약관 문서 주소다.
  const UrlLauncherInAppBrowser({
    this.launch = _launchInApp,
    this.legalUrl = '',
  });

  final Future<bool> Function(Uri url) launch;
  final String legalUrl;

  @override
  Future<bool> open(Uri url) async {
    final raw = url.toString();
    final allowed = allowedBlogUrl(raw) ?? allowedLegalUrl(raw, legalUrl);
    if (allowed == null) return false;
    try {
      return await launch(allowed);
    } catch (_) {
      return false;
    }
  }
}

Future<bool> _launchInApp(Uri url) =>
    launchUrl(url, mode: LaunchMode.inAppBrowserView);

final inAppBrowserProvider = Provider<InAppBrowser>(
  (ref) =>
      UrlLauncherInAppBrowser(legalUrl: ref.watch(appConfigProvider).legalUrl),
);

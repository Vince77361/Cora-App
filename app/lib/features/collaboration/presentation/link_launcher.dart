import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

// 링크 검사는 `core/browser`로 옮겼다(규칙이 두 곳으로 갈라지지 않게). 협업 화면 셋이 이 import로 계속 쓴다.
export '../../../core/browser/openable_link.dart' show openableLink;

/// 바깥 브라우저에서 주소를 연다. 열 수 없으면 false.
abstract class ExternalLinkLauncher {
  Future<bool> open(Uri url);
}

class UrlLauncherExternalLinkLauncher implements ExternalLinkLauncher {
  const UrlLauncherExternalLinkLauncher();

  @override
  Future<bool> open(Uri url) async {
    try {
      return await launchUrl(url, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}

final externalLinkLauncherProvider = Provider<ExternalLinkLauncher>(
  (ref) => const UrlLauncherExternalLinkLauncher(),
);

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

/// 승인 화면 주소를 여는 일만 맡는다. 결과는 돌려주지 않는다. 서버가 돌아오는 주소로 받아 딥링크로 앱을 다시 연다.
/// 열지 못했으면 던진다.
abstract class ConnectUrlLauncher {
  Future<void> open(String url);
}

/// 실제 실행기. 외부 브라우저(`externalApplication`)로 연다. 소셜 로그인(`oauth_launcher.dart`)과 같은 이유다:
/// 앱 안의 브라우저 창은 사용자가 닫아도 앱이 알 방법이 없고, 외부 브라우저는 앱이 뒤로 갔다 돌아올 때
/// 생명주기 사건이 나와서 취소를 알아챌 수 있다.
class UrlLauncherConnectUrlLauncher implements ConnectUrlLauncher {
  const UrlLauncherConnectUrlLauncher();

  @override
  Future<void> open(String url) async {
    final uri = Uri.tryParse(url);
    // 서버 응답이 이상해도 앱이 임의의 스킴(전화·다른 앱)을 열지 않게 https만 연다.
    if (uri == null || uri.scheme != 'https') {
      throw ArgumentError('connect url must be https');
    }
    final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    // false는 브라우저를 열지 못했다는 뜻이다(열 앱이 없거나 기기가 막았다).
    if (!opened) throw StateError('connect url was not launched');
  }
}

/// 기본값이 실제 실행기라서 main에서 따로 바꿔 끼우지 않는다. 테스트가 브라우저를 띄우지 않는 가짜로 바꾼다.
final connectUrlLauncherProvider = Provider<ConnectUrlLauncher>(
  (ref) => const UrlLauncherConnectUrlLauncher(),
);

import 'package:cora/core/browser/in_app_browser.dart';

/// 손으로 쓴 가짜 앱 안 브라우저. 열라고 한 주소를 기록하고 [result]로 답한다.
class FakeInAppBrowser implements InAppBrowser {
  FakeInAppBrowser({this.result = true});

  /// 열었는지 여부로 돌려줄 값.
  bool result;

  final opened = <Uri>[];

  @override
  Future<bool> open(Uri url) async {
    opened.add(url);
    return result;
  }
}

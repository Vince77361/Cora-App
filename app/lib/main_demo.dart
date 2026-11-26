import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import 'core/network/timeout_http_client.dart';
import 'features/demo/demo_app.dart';
import 'features/demo/shared/demo_naver_search.dart';

/// 서버·Supabase 없이 모든 화면을 목업 데이터로 띄우는 앱의 시작점.
/// 실행: `flutter run -t lib/main_demo.dart`
///
/// 가게 사장님의 첫 단계 "네이버에서 내 가게 찾기"만 로컬 서버로 실제 검색을 할 수 있다(자세한 것은
/// `features/demo/g5/naver_search_page.dart` 머리의 안내). Supabase 주소·키와 API 주소(`config/dev.json`)에 더해
/// 소유자 계정(`config/demo.json`) 또는 `--dart-define=DEMO_LIVE_NAVER=on`이 있어야 켜진다. 아니면 Supabase를
/// 아예 띄우지 않아 지금처럼 서버 없이 돈다.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final account = DemoLiveConfig.account;
  if (account != null) {
    try {
      // 실제 앱(main.dart)과 같은 초기화다. 다만 시연 계정의 세션은 기기에 저장하지 않는다(EmptyLocalStorage):
      // 시연 기기에 그 계정의 리프레시 토큰이 남지 않게, 실행할 때마다 새로 로그인한다.
      await Supabase.initialize(
        url: DemoLiveConfig.supabaseUrl,
        publishableKey: DemoLiveConfig.supabaseAnonKey,
        httpClient: TimeoutHttpClient(http.Client()),
        authOptions: const FlutterAuthClientOptions(
          localStorage: EmptyLocalStorage(),
          persistSession: false,
          // 시연은 링크로 로그인하지 않는다. 딥 링크를 세션으로 바꾸는 감시도 켜지 않는다.
          detectSessionInUri: false,
        ),
      );
      demoNaverSearch = LiveDemoNaverSearch(
        apiBaseUrl: DemoLiveConfig.apiBaseUrl,
        token: SupabaseDemoAccessToken.supabase(
          Supabase.instance.client.auth,
          account,
        ),
      );
    } catch (error) {
      // 초기화가 실패해도 시연은 이어 간다(가짜 후보). 값이 남지 않게 오류 종류만 적는다.
      debugPrint('시연: 실제 네이버 검색을 켜지 못해 고정 후보를 씁니다 (${error.runtimeType}).');
    }
  }
  runApp(const ProviderScope(child: DemoApp()));
}

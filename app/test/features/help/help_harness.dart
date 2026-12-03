import 'package:cora/core/browser/in_app_browser.dart';
import 'package:cora/core/config/app_config.dart';
import 'package:cora/core/config/app_config_provider.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_in_app_browser.dart';
import '../../support/pump_cora_app.dart';
import '../collaboration/collaboration_harness.dart' show FakeMailLauncher;
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp;

const testLegalUrl = 'https://cora.example/legal';
const testOperatorEmail = 'help@cora.example';

/// 약관 주소와 운영자 메일이 채워진 시험 설정.
AppConfig helpConfig({
  String legalUrl = testLegalUrl,
  String operatorEmail = testOperatorEmail,
}) => AppConfig(
  env: CoraEnv.dev,
  supabaseUrl: 'https://example.supabase.co',
  supabaseAnonKey: 'anon',
  apiBaseUrl: 'http://127.0.0.1:3000',
  authAdapter: AuthAdapter.fake,
  operatorEmail: operatorEmail,
  legalUrl: legalUrl,
);

/// 로그인한 크리에이터로 앱을 띄우고 고객센터(E8)를 연다. 가짜 브라우저와 가짜 메일 앱을 끼운다.
Future<void> pumpHelp(
  WidgetTester tester, {
  FakeInAppBrowser? browser,
  FakeMailLauncher? mail,
  String legalUrl = testLegalUrl,
  String operatorEmail = testOperatorEmail,
  bool smallPhoneLargeText = false,
  bool canvasPhone = false,
  List<Override> overrides = const [],
}) async {
  await pumpCreatorApp(
    tester,
    smallPhoneLargeText: smallPhoneLargeText,
    mail: mail ?? FakeMailLauncher(),
    overrides: [
      appConfigProvider.overrideWithValue(
        helpConfig(legalUrl: legalUrl, operatorEmail: operatorEmail),
      ),
      inAppBrowserProvider.overrideWithValue(browser ?? FakeInAppBrowser()),
      ...overrides,
    ],
  );
  if (canvasPhone) useCanvasPhone(tester);
  routerOf(tester).push(AppRoutes.help);
  await tester.pumpAndSettle();
}

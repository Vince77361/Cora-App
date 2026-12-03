import 'package:cora/core/navigation/app_routes.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/pump_cora_app.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp;

/// 로그인한 크리에이터로 앱을 띄우고 고객센터(E8)를 연다.
Future<void> pumpHelp(
  WidgetTester tester, {
  bool smallPhoneLargeText = false,
  bool canvasPhone = false,
}) async {
  await pumpCreatorApp(tester, smallPhoneLargeText: smallPhoneLargeText);
  if (canvasPhone) useCanvasPhone(tester);
  routerOf(tester).push(AppRoutes.help);
  await tester.pumpAndSettle();
}

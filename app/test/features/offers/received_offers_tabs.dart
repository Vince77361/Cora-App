import 'package:flutter_test/flutter_test.dart';

/// 받은 오퍼 화면의 `진행 중` 탭을 누른다. 요약 상자 칸도 같은 이름이라 글자로는 둘이 잡혀서, 탭의 접근성
/// 이름(칸은 `진행 중 {수}`)으로 찾는다.
Future<void> tapActiveTab(WidgetTester tester) async {
  await tester.tap(find.bySemanticsLabel('진행 중'));
  await tester.pumpAndSettle();
}

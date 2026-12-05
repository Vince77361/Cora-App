import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/reels/presentation/widgets/reel_report_flow.dart';
import 'package:cora/features/reports/domain/featured_post_report_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../reports/fake_featured_post_report_repository.dart';

Future<void> _pump(WidgetTester tester) async {
  useCanvasPhone(tester);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        featuredPostReportRepositoryProvider.overrideWithValue(
          FakeFeaturedPostReportRepository(),
        ),
      ],
      child: MaterialApp(
        theme: coraLightTheme,
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: TextButton(
                onPressed: () => reportFromMore(context, postId: 'p1'),
                child: const Text('열기'),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('열기'));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('keeps the more menu as tall as its one row', (tester) async {
    await _pump(tester);

    // 높이 계수가 없으면 시트의 최대 높이(화면의 9/16)까지 늘어난다.
    final height = tester.getSize(find.byType(BottomSheet)).height;
    expect(height, lessThan(120));
  });

  testWidgets('shows the result notice above the propose button', (
    tester,
  ) async {
    await _pump(tester);
    await tester.tap(find.text('신고하기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(find.text('신고하기').last);
    await tester.pumpAndSettle();

    final screen = tester.view.physicalSize / tester.view.devicePixelRatio;
    final bottom = tester.getBottomLeft(find.text('신고를 접수했어요.')).dy;
    expect(
      screen.height - bottom,
      greaterThanOrEqualTo(CoraPrimaryButton.height + 32),
    );
  });
}

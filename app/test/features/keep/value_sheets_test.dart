import 'package:cora/core/l10n/cora_locale.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/keep/presentation/widgets/value_sheets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';

/// 시트를 열고 결과를 모아 둔다.
Future<List<({DateTime? date})?>> _open(
  WidgetTester tester, {
  required DateTime today,
  DateTime? initial,
}) async {
  useCanvasPhone(tester);
  final results = <({DateTime? date})?>[];
  await tester.pumpWidget(
    MaterialApp(
      locale: coraLocale,
      supportedLocales: coraSupportedLocales,
      localizationsDelegates: coraLocalizationsDelegates,
      theme: coraLightTheme,
      home: Builder(
        builder: (context) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () async => results.add(
                await showAvailableDateSheet(
                  context,
                  today: today,
                  initial: initial,
                  title: '다음에 가능한 날',
                ),
              ),
              child: const Text('열기'),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('열기'));
  await tester.pumpAndSettle();
  return results;
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('saving without touching the date keeps a past value as it was', (
    tester,
  ) async {
    final today = DateTime(2026, 12, 5);
    final results = await _open(
      tester,
      today: today,
      initial: DateTime(2026, 12, 1),
    );

    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();

    expect(results.single!.date, DateTime(2026, 12, 1));
  });

  testWidgets('saving without touching the date keeps a future value too', (
    tester,
  ) async {
    final results = await _open(
      tester,
      today: DateTime(2026, 12, 5),
      initial: DateTime(2026, 12, 20),
    );

    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();

    expect(results.single!.date, DateTime(2026, 12, 20));
  });

  testWidgets('with no value the sheet starts on today', (tester) async {
    final results = await _open(tester, today: DateTime(2026, 12, 5));

    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();

    expect(results.single!.date, DateTime(2026, 12, 5));
  });

  testWidgets('picking another day returns that day', (tester) async {
    final results = await _open(
      tester,
      today: DateTime(2026, 12, 5),
      initial: DateTime(2026, 12, 1),
    );

    await tester.tap(find.text('18'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('저장'));
    await tester.pumpAndSettle();

    expect(results.single!.date, DateTime(2026, 12, 18));
  });

  testWidgets('shows the calendar with Korean month and weekday names', (
    tester,
  ) async {
    await _open(
      tester,
      today: DateTime(2026, 12, 5),
      initial: DateTime(2026, 12, 20),
    );

    expect(find.text('2026년 12월'), findsOneWidget);
    expect(find.text('December 2026'), findsNothing);
    for (final weekday in ['일', '월', '화', '수', '목', '금', '토']) {
      expect(find.text(weekday), findsWidgets, reason: weekday);
    }
  });
}

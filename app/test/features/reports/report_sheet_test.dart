import 'dart:async';

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/reports/domain/featured_post_report_repository.dart';
import 'package:cora/features/reports/domain/reported_post_ids.dart';
import 'package:cora/features/reports/presentation/report_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_featured_post_report_repository.dart';

/// `열기`를 누르면 시트가 올라오고, 시트가 돌려준 값을 [results]에 쌓는다.
Future<List<bool>> _pump(
  WidgetTester tester,
  FakeFeaturedPostReportRepository repo, {
  ThemeData? theme,
  bool largeText = false,
  double? bottomClearance,
}) async {
  if (largeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final results = <bool>[];
  await tester.pumpWidget(
    ProviderScope(
      overrides: [featuredPostReportRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp(
        theme: theme ?? coraLightTheme,
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: TextButton(
                onPressed: () async => results.add(
                  await showReportSheet(
                    context,
                    postId: 'p1',
                    bottomClearance: bottomClearance ?? 24,
                  ),
                ),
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
  return results;
}

Finder get _submit => find.text('신고하기').last;

void main() {
  setUpAll(loadAppFonts);
  late SemanticsHandle semantics;
  setUp(() => semantics = SemanticsBinding.instance.ensureSemantics());
  tearDown(() => semantics.dispose());

  for (final (label, theme) in [
    ('light', coraLightTheme),
    ('dark', coraDarkTheme),
  ]) {
    testWidgets(
      'shows the title, four reasons, the detail field and a disabled button ($label)',
      (tester) async {
        await _pump(tester, FakeFeaturedPostReportRepository(), theme: theme);

        expect(find.text('어떤 문제가 있나요?'), findsOneWidget);
        for (final reason in ['다른 사람의 콘텐츠예요', '부적절한 콘텐츠예요', '광고·스팸이에요', '기타']) {
          expect(find.text(reason), findsOneWidget);
        }
        expect(find.text('자세히 (선택)'), findsOneWidget);
        expect(find.text('신고하기'), findsOneWidget);
        // 사유를 고르기 전에는 눌러도 보내지 않는다.
        final repo = FakeFeaturedPostReportRepository();
        await tester.tap(_submit);
        await tester.pump();
        expect(repo.reports, isEmpty);
      },
    );
  }

  testWidgets(
    'sends the picked reason with the note, then closes and says it was filed',
    (tester) async {
      final repo = FakeFeaturedPostReportRepository();
      final results = await _pump(tester, repo);

      await tester.tap(find.text('부적절한 콘텐츠예요'));
      await tester.pump();
      await tester.enterText(find.byType(EditableText), '  보기 불편해요 ');
      await tester.tap(_submit);
      await tester.pumpAndSettle();

      expect(repo.reports.single.postId, 'p1');
      expect(repo.reports.single.reason, ReportReason.inappropriateContent);
      expect(repo.reports.single.note, '  보기 불편해요 ');
      expect(results, [true]);
      expect(find.text('어떤 문제가 있나요?'), findsNothing);
      expect(find.text('신고를 접수했어요.'), findsOneWidget);
    },
  );

  testWidgets('keeps the notice above the bottom clearance it was given', (
    tester,
  ) async {
    await _pump(
      tester,
      FakeFeaturedPostReportRepository(),
      bottomClearance: 120,
    );

    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pumpAndSettle();

    final screen = tester.view.physicalSize / tester.view.devicePixelRatio;
    final bottom = tester.getBottomLeft(find.text('신고를 접수했어요.')).dy;
    expect(screen.height - bottom, greaterThanOrEqualTo(120));
  });

  testWidgets('remembers the reported post for filed, duplicate and missing', (
    tester,
  ) async {
    for (final failure in <Object?>[
      null,
      const ReportAlreadyFiled(),
      const ReportTargetMissing(),
    ]) {
      await _pump(tester, FakeFeaturedPostReportRepository([failure]));
      final container = ProviderScope.containerOf(
        tester.element(find.byType(Scaffold).first),
      );
      expect(container.read(reportedPostIdsProvider), isEmpty);

      await tester.tap(find.text('기타'));
      await tester.pump();
      await tester.tap(_submit);
      await tester.pumpAndSettle();

      expect(container.read(reportedPostIdsProvider), {'p1'});
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });

  testWidgets('does not remember the post when the request fails', (
    tester,
  ) async {
    await _pump(
      tester,
      FakeFeaturedPostReportRepository([const ReportFailure()]),
    );
    final container = ProviderScope.containerOf(
      tester.element(find.byType(Scaffold).first),
    );

    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pumpAndSettle();

    expect(container.read(reportedPostIdsProvider), isEmpty);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('toasts above the open sheet every time the request fails', (
    tester,
  ) async {
    await _pump(
      tester,
      FakeFeaturedPostReportRepository([const ReportFailure()]),
    );

    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pumpAndSettle();

    // 시트가 열린 채 그 위에 토스트로 뜨고, 시트 안에는 문구가 남지 않는다.
    expect(find.text('신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(FeaturedPostReportSheet),
        matching: find.text('신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.'),
      ),
      findsNothing,
    );
    expect(find.byType(FeaturedPostReportSheet), findsOneWidget);
    // 토스트의 아래 끝이 확정 단추의 위 끝보다 위라서 다시 누르는 단추를 가리지 않는다.
    final toast = tester.getRect(
      find
          .ancestor(
            of: find.text('신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.'),
            matching: find.byType(Material),
          )
          .first,
    );
    expect(toast.bottom, lessThanOrEqualTo(tester.getRect(_submit).top));

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), findsNothing);
    await tester.tap(_submit);
    await tester.pumpAndSettle();
    expect(find.text('신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('closes with the duplicate message when the server says 409', (
    tester,
  ) async {
    final repo = FakeFeaturedPostReportRepository([const ReportAlreadyFiled()]);
    final results = await _pump(tester, repo);

    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pumpAndSettle();

    expect(results, [true]);
    expect(find.text('이미 신고한 콘텐츠예요.'), findsOneWidget);
  });

  testWidgets('closes when the post is already gone', (tester) async {
    final repo = FakeFeaturedPostReportRepository([
      const ReportTargetMissing(),
    ]);
    final results = await _pump(tester, repo);

    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pumpAndSettle();

    expect(results, [true]);
    expect(find.text('대상을 찾을 수 없어요.'), findsOneWidget);
  });

  testWidgets('stays open with a toast when the request fails, and can retry', (
    tester,
  ) async {
    final repo = FakeFeaturedPostReportRepository([
      const ReportFailure(),
      null,
    ]);
    final results = await _pump(tester, repo);

    await tester.tap(find.text('광고·스팸이에요'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pumpAndSettle();

    expect(results, isEmpty);
    expect(find.text('어떤 문제가 있나요?'), findsOneWidget);
    expect(find.text('신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);

    // 토스트가 단추를 덮고 있으니 사라진 뒤에 다시 누른다.
    await tester.pump(const Duration(seconds: 4));
    await tester.tap(_submit);
    await tester.pumpAndSettle();
    expect(repo.reports, hasLength(2));
    expect(results, [true]);
  });

  testWidgets('sends only once while a request is running', (tester) async {
    final gate = Completer<void>();
    final repo = FakeFeaturedPostReportRepository()..gate = gate;
    await _pump(tester, repo);

    await tester.tap(find.text('기타'));
    await tester.pump();
    await tester.tap(_submit);
    await tester.pump();
    await tester.tap(_submit, warnIfMissed: false);
    await tester.pump();
    gate.complete();
    await tester.pumpAndSettle();

    expect(repo.reports, hasLength(1));
  });

  testWidgets('closing the sheet without reporting returns false', (
    tester,
  ) async {
    final repo = FakeFeaturedPostReportRepository();
    final results = await _pump(tester, repo);

    await tester.tapAt(const Offset(195, 60));
    await tester.pumpAndSettle();

    expect(results, [false]);
    expect(repo.reports, isEmpty);
  });

  testWidgets('limits the note to 200 characters', (tester) async {
    await _pump(tester, FakeFeaturedPostReportRepository());

    await tester.enterText(find.byType(EditableText), '가' * 250);

    final text = tester.widget<EditableText>(find.byType(EditableText));
    expect(text.controller.text.length, 200);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await _pump(tester, FakeFeaturedPostReportRepository(), largeText: true);

    expect(tester.takeException(), isNull);
    expect(find.text('어떤 문제가 있나요?'), findsOneWidget);
  });
}

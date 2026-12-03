import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_page_header.dart';
import 'package:cora/core/ui/cora_step_header.dart' show CoraBackButton;
import 'package:cora/features/help/domain/faq.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/features/help/presentation/pages/help_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../store_browse/creator_app_harness.dart' show topPath;
import '../../support/fake_in_app_browser.dart';
import '../collaboration/collaboration_harness.dart' show FakeMailLauncher;
import 'help_harness.dart';

Finder _answer(int i) => find.text(faqs[i].answer);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the header, heading, search box and five questions', (
    tester,
  ) async {
    await pumpHelp(tester);

    expect(topPath(tester), AppRoutes.help);
    expect(find.byType(HelpPage), findsOneWidget);
    expect(find.text('고객센터'), findsOneWidget);
    expect(find.text('무엇을 도와드릴까요?'), findsOneWidget);
    expect(find.text('정산, 계약, 신고…'), findsOneWidget);
    for (final f in faqs) {
      expect(find.text(f.question), findsOneWidget);
    }
    expect(find.text('약관 보기'), findsOneWidget);
    expect(find.text('1:1 문의하기'), findsOneWidget);
  });

  testWidgets('opens the first question by default and only one at a time', (
    tester,
  ) async {
    await pumpHelp(tester);

    expect(_answer(0), findsOneWidget);
    expect(_answer(1), findsNothing);
    expect(find.text('−'), findsOneWidget);
    expect(find.text('+'), findsNWidgets(4));

    await tester.tap(find.text(faqs[2].question));
    await tester.pumpAndSettle();
    expect(_answer(0), findsNothing);
    expect(_answer(2), findsOneWidget);
    expect(find.text('−'), findsOneWidget);

    // 열린 질문을 다시 누르면 모두 닫힌다.
    await tester.tap(find.text(faqs[2].question));
    await tester.pumpAndSettle();
    expect(_answer(2), findsNothing);
    expect(find.text('−'), findsNothing);
  });

  testWidgets('shows matching questions closed while searching', (
    tester,
  ) async {
    await pumpHelp(tester);

    await tester.enterText(find.byType(TextField), '회원 탈퇴');
    await tester.pumpAndSettle();
    expect(find.text(faqs[4].question), findsOneWidget);
    expect(find.text(faqs[0].question), findsNothing);
    expect(_answer(4), findsNothing);
    expect(find.text('+'), findsOneWidget);

    await tester.tap(find.text(faqs[4].question));
    await tester.pumpAndSettle();
    expect(_answer(4), findsOneWidget);

    // 검색어를 지우면 처음 모양(첫 질문만 열림)으로 돌아온다.
    await tester.enterText(find.byType(TextField), '');
    await tester.pumpAndSettle();
    expect(find.text(faqs[0].question), findsOneWidget);
    expect(_answer(0), findsOneWidget);
    expect(_answer(4), findsNothing);
  });

  testWidgets('shows the empty search message', (tester) async {
    await pumpHelp(tester);

    await tester.enterText(find.byType(TextField), '없는말없는말');
    await tester.pumpAndSettle();
    expect(find.text('찾는 질문이 없어요.'), findsOneWidget);
    for (final f in faqs) {
      expect(find.text(f.question), findsNothing);
    }
  });

  testWidgets('names the search box for screen readers', (tester) async {
    await pumpHelp(tester);

    final semantics = tester.getSemantics(find.byType(TextField));
    expect(semantics.label, contains('질문 검색'));
  });

  testWidgets('lays out like the canvas at 390 x 844', (tester) async {
    await pumpHelp(tester, canvasPhone: true);

    // 머리 높이 64, 제목은 머리 아래 4, 좌우 16 + 8.
    expect(tester.getSize(find.byType(CoraPageHeader)).height, 64);
    final heading = tester.getTopLeft(find.text('무엇을 도와드릴까요?'));
    expect(heading.dx, 24);
    // 검색 칸: 높이 52, 좌우 16.
    final search = tester.getRect(find.byKey(HelpPage.searchBoxKey));
    expect(search.left, 16);
    expect(search.right, 374);
    expect(search.height, 52);
    // 질문 목록: 검색 칸 아래 14, 둥근 22 상자, 좌우 16.
    final list = tester.getRect(find.byKey(HelpPage.listKey));
    expect(list.top, search.bottom + 14);
    expect(list.left, 16);
    expect(list.right, 374);
    // 질문 줄은 최소 52.
    final row = tester.getRect(find.byKey(HelpPage.rowKey(1)));
    expect(row.height, greaterThanOrEqualTo(52));
    // 아래 버튼: 높이 58, 간격 8, 폭 1 : 1.6, 맨 아래가 화면 아래에서 32.
    final terms = tester.getRect(find.byKey(HelpPage.termsButtonKey));
    final inquiry = tester.getRect(find.byKey(HelpPage.inquiryButtonKey));
    expect(terms.height, 58);
    expect(inquiry.height, 58);
    expect(inquiry.left - terms.right, 8);
    expect(terms.left, 16);
    expect(inquiry.right, 374);
    expect(inquiry.width / terms.width, closeTo(1.6, 0.02));
    expect(844 - inquiry.bottom, 32);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await pumpHelp(tester, smallPhoneLargeText: true);

    expect(tester.takeException(), isNull);
    await tester.tap(find.text(faqs[3].question));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('1:1 문의하기'), findsOneWidget);
  });

  testWidgets('goes back to the screen below', (tester) async {
    await pumpHelp(tester);

    await tester.tap(find.byType(CoraBackButton));
    await tester.pumpAndSettle();
    expect(find.byType(HelpPage), findsNothing);
  });

  testWidgets('opens the legal page and the inquiry mail', (tester) async {
    final browser = FakeInAppBrowser();
    final mail = FakeMailLauncher();
    await pumpHelp(tester, browser: browser, mail: mail);

    await tester.tap(find.text('약관 보기'));
    await tester.pumpAndSettle();
    expect(browser.opened.map((u) => u.toString()), [testLegalUrl]);

    await tester.tap(find.text('1:1 문의하기'));
    await tester.pumpAndSettle();
    expect(mail.composed, hasLength(1));
    expect(mail.composed.single.to, testOperatorEmail);
    expect(mail.composed.single.subject, '[Cora] 문의');
    expect(find.text('메일 앱을 열지 못했어요.'), findsNothing);
    expect(find.text('약관 문서를 열지 못했어요.'), findsNothing);
  });

  testWidgets('shows a notice when the legal url is empty', (tester) async {
    final browser = FakeInAppBrowser();
    await pumpHelp(tester, browser: browser, legalUrl: '');

    await tester.tap(find.text('약관 보기'));
    await tester.pump();
    expect(find.text('약관 문서를 열지 못했어요.'), findsOneWidget);
    expect(browser.opened, isEmpty);

    // 안내는 다 나타난 뒤 3초 동안 떠 있다가 사라진다.
    await tester.pump(const Duration(seconds: 2));
    expect(find.text('약관 문서를 열지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    await tester.pumpAndSettle();
    expect(find.text('약관 문서를 열지 못했어요.'), findsNothing);
  });

  testWidgets('shows a notice when the browser cannot open the legal page', (
    tester,
  ) async {
    await pumpHelp(tester, browser: FakeInAppBrowser(result: false));

    await tester.tap(find.text('약관 보기'));
    await tester.pump();
    expect(find.text('약관 문서를 열지 못했어요.'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 4));
  });

  testWidgets('shows the mail notice when the mail app cannot open', (
    tester,
  ) async {
    final mail = FakeMailLauncher()..opens = false;
    await pumpHelp(tester, mail: mail);

    await tester.tap(find.text('1:1 문의하기'));
    await tester.pump();
    expect(mail.composed, hasLength(1));
    expect(find.text('메일 앱을 열지 못했어요.'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 4));
  });

  testWidgets('shows the mail notice without composing when no operator email '
      'is set', (tester) async {
    final mail = FakeMailLauncher();
    await pumpHelp(tester, mail: mail, operatorEmail: '');

    await tester.tap(find.text('1:1 문의하기'));
    await tester.pump();
    expect(mail.composed, isEmpty);
    expect(find.text('메일 앱을 열지 못했어요.'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 4));
  });

  testWidgets('keeps the inquiry button lime in dark', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await pumpHelp(tester);

    final dark = CoraColors.dark;
    Color? fill(Key key) {
      final box = tester.widget<DecoratedBox>(
        find
            .descendant(
              of: find.byKey(key),
              matching: find.byType(DecoratedBox),
            )
            .first,
      );
      return (box.decoration as BoxDecoration).color;
    }

    expect(fill(HelpPage.inquiryButtonKey), const Color(0xFFC6FF3D));
    expect(fill(HelpPage.termsButtonKey), const Color(0xFF2A2D33));
    expect(fill(HelpPage.termsButtonKey), dark.subtleAction);
    final label = tester.widget<Text>(
      find.descendant(
        of: find.byKey(HelpPage.inquiryButtonKey),
        matching: find.text('1:1 문의하기'),
      ),
    );
    expect(label.style?.color, const Color(0xFF1F2A00));
    // 질문 상자와 검색 칸은 다크 surface다.
    final list = tester.widget<Container>(find.byKey(HelpPage.listKey));
    expect((list.decoration as BoxDecoration).color, const Color(0xFF1C1E22));
  });
}

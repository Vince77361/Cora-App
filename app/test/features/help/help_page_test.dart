import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_page_header.dart';
import 'package:cora/core/ui/cora_step_header.dart' show CoraBackButton;
import 'package:cora/features/help/domain/faq.dart';
import 'package:cora/features/help/presentation/pages/help_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../store_browse/creator_app_harness.dart' show topPath;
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
}

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/collaboration/presentation/pages/submit_link_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../../support/load_app_fonts.dart';
import '../store_browse/creator_app_harness.dart';
import 'collaboration_harness.dart';
import 'fake_collaboration_repository.dart';

const _id = 'c0ffee11-aaaa-bbbb-cccc-000000000001';
const _link = 'https://www.instagram.com/reel/abc?views=4320';

Future<FakeCollaborationRepository> _openSubmit(
  WidgetTester tester, {
  CollaborationFailure? fail,
}) async {
  final repo = FakeCollaborationRepository(active: [collaboration()])
    ..failAction = fail;
  await pumpCollaboration(tester, repo: repo, clock: FakeClock());
  await tester.tap(find.text('콘텐츠 링크 제출'));
  await tester.pumpAndSettle();
  expect(topPath(tester), AppRoutes.creatorCollaborationSubmit(_id));
  return repo;
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('submits a link and moves to counting', (tester) async {
    final repo = await _openSubmit(tester);

    expect(find.text('올린 콘텐츠의\n링크를 붙여 주세요'), findsOneWidget);
    expect(find.text('콘텐츠 링크'), findsOneWidget);
    expect(find.text('제출한 뒤에는 고칠 수 없어요.'), findsOneWidget);
    // 비어 있으면 제출할 수 없다.
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();
    expect(repo.submitted, isEmpty);

    await tester.enterText(find.byType(TextField), _link);
    await tester.pump();
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();

    expect(repo.submitted, [(id: _id, url: _link)]);
    // A7로 돌아오고 집계 중으로 바뀐다.
    expect(topPath(tester), AppRoutes.creatorCollaboration(_id));
    expect(find.text('집계 중이에요 · 7일 남음'), findsOneWidget);
    expect(find.text('4,320회'), findsNothing);
  });

  testWidgets('starts typing when the label of the field is tapped', (
    tester,
  ) async {
    await _openSubmit(tester);

    await tester.tap(find.text('콘텐츠 링크'));
    await tester.pump();

    expect(tester.testTextInput.isVisible, isTrue);
  });

  testWidgets('toasts the server message for a link that is not mine', (
    tester,
  ) async {
    final repo = await _openSubmit(
      tester,
      fail: const CollaborationFailure(
        conflict: true,
        message: '내 계정의 게시물만 제출할 수 있어요.',
      ),
    );

    await tester.enterText(find.byType(TextField), _link);
    await tester.pump();
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();

    // 토스트로만 뜨고 제출 단추 위 본문에는 남지 않는다.
    expect(find.text('내 계정의 게시물만 제출할 수 있어요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(SubmitLinkPage),
        matching: find.text('내 계정의 게시물만 제출할 수 있어요.'),
      ),
      findsNothing,
    );
    expect(repo.submitted, isEmpty);
    expect(topPath(tester), AppRoutes.creatorCollaborationSubmit(_id));

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('내 계정의 게시물만 제출할 수 있어요.'), findsNothing);
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();
    expect(find.text('내 계정의 게시물만 제출할 수 있어요.'), findsOneWidget);

    // 고쳐서 다시 낼 수 있다(화면이 멈추지 않는다).
    await tester.pump(const Duration(seconds: 4));
    repo.failAction = null;
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();
    expect(repo.submitted, hasLength(1));
  });

  testWidgets('toasts the format message from the server', (tester) async {
    await _openSubmit(
      tester,
      fail: const CollaborationFailure(message: '링크 형식을 확인해 주세요.'),
    );

    await tester.enterText(find.byType(TextField), 'abc');
    await tester.pump();
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();

    expect(find.text('링크 형식을 확인해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('toasts a generic message when the server gives none', (
    tester,
  ) async {
    await _openSubmit(tester, fail: const CollaborationFailure());

    await tester.enterText(find.byType(TextField), _link);
    await tester.pump();
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();

    expect(find.text('제출하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('toasts the server message when a blog post is not found', (
    tester,
  ) async {
    const message =
        '블로그 글을 찾지 못했어요. 전체 공개로 올렸는지 확인하고, 방금 올렸다면 몇 분 뒤 다시 제출해 주세요.';
    final repo = await _openSubmit(
      tester,
      fail: const CollaborationFailure(conflict: true, message: message),
    );

    await tester.enterText(
      find.byType(TextField),
      'https://blog.naver.com/min_daily/223000000001',
    );
    await tester.pump();
    await tester.tap(find.text('제출하기'));
    await tester.pumpAndSettle();

    // 앱은 서버 문구를 그대로 보이고, 제출은 되지 않은 채 제출 화면에 머문다.
    expect(repo.submitted, isEmpty);
    expect(find.text(message), findsOneWidget);
    expect(topPath(tester), AppRoutes.creatorCollaborationSubmit(_id));
  });
}

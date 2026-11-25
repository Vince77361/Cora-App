import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/retrospective/domain/retro_chip.dart';
import 'package:cora/features/retrospective/domain/retrospective.dart';
import 'package:cora/features/retrospective/domain/retrospective_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import 'fake_retrospective_repository.dart';
import 'retro_harness.dart';

Finder get _justOnce => find.text('이번만 할래요');
Finder get _newProposal => find.text('새 제안 만들기');

/// 고른 항목은 `notifyTabSelected`, 나머지는 `surface` 바탕이다.
Color? _chipColor(WidgetTester tester, String label) {
  final box = tester.widget<DecoratedBox>(
    find
        .ancestor(of: find.text(label), matching: find.byType(DecoratedBox))
        .first,
  );
  return (box.decoration as BoxDecoration).color;
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows role-specific chips and the privacy note', (tester) async {
    await pumpRetro(tester);

    expect(find.text('상대에게 보이지 않는 회고'), findsOneWidget);
    expect(find.text('모아 스튜디오'), findsOneWidget);
    expect(find.text('게시 완료'), findsOneWidget);
    expect(find.text('잘 맞았던 점'), findsOneWidget);
    expect(find.text('다음엔 바꾸고 싶은 점'), findsOneWidget);
    for (final label in [
      '촬영 방식의 자유',
      '빠른 피드백',
      '정확한 제품 정보',
      '정산 약속',
      '배송 기간',
      '제품 사용 기간',
      '수정 횟수',
      '소통 속도',
    ]) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    expect(find.text('콘텐츠 완성도'), findsNothing);
    expect(find.text('다음에 가능한 날'), findsOneWidget);
    expect(find.text('다음 희망 제작비'), findsOneWidget);
    expect(find.text('이 가게와 다시 만날래요?'), findsOneWidget);
  });

  testWidgets('shows the commissioner chips and the question by counterpart', (
    tester,
  ) async {
    // 브랜드: 크리에이터를 돌아본다. `브랜드 이해`.
    await pumpRetro(
      tester,
      collab: settledCollaboration(
        role: CollaborationRole.commissioner,
        kind: CollaborationKind.brandContract,
        name: '서윤의 작은 취향',
      ),
    );
    for (final label in [
      '콘텐츠 완성도',
      '일정 준수',
      '소통',
      '브랜드 이해',
      '일정',
      '수정 과정',
      '소통 속도',
      '조건',
    ]) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    expect(find.text('촬영 방식의 자유'), findsNothing);
    expect(find.text('이 크리에이터와 다시 만날래요?'), findsOneWidget);
  });

  testWidgets('a store owner sees 가게 이해 instead of 브랜드 이해', (tester) async {
    await pumpRetro(
      tester,
      collab: settledCollaboration(
        role: CollaborationRole.commissioner,
        name: '서윤의 작은 취향',
      ),
    );

    expect(find.text('가게 이해'), findsOneWidget);
    expect(find.text('브랜드 이해'), findsNothing);
  });

  testWidgets('a creator toward a brand asks about meeting the brand again', (
    tester,
  ) async {
    await pumpRetro(
      tester,
      collab: settledCollaboration(
        kind: CollaborationKind.brandContract,
        name: '결 리빙',
      ),
    );

    expect(find.text('이 브랜드와 다시 만날래요?'), findsOneWidget);
    expect(find.text('결 리빙'), findsOneWidget);
  });

  testWidgets('shows the two canvas buttons and no separate save button', (
    tester,
  ) async {
    await pumpRetro(tester);

    expect(_justOnce, findsOneWidget);
    expect(_newProposal, findsOneWidget);
    expect(
      find.text('회고는 나만 봐요. 새 제안은 지난 합의를 고치지 않고 새로 만들어요.'),
      findsOneWidget,
    );
    expect(find.text('저장'), findsNothing);
    expect(find.text('회고 저장'), findsNothing);
  });

  testWidgets('just this once saves with want-again false and closes', (
    tester,
  ) async {
    final env = await pumpRetro(tester);

    await _tap(tester, find.text('촬영 방식의 자유'));
    await _tap(tester, find.text('수정 횟수'));
    await _tap(tester, _justOnce);

    final save = env.repo.saves.single;
    expect(save.id, retroCollabId);
    expect(save.input.wantAgain, isFalse);
    expect(save.input.goodPoints, [RetroChip.freedom]);
    expect(save.input.changePoints, [RetroChip.revisionCount]);
    // 닫혀 이전 화면으로 돌아오고, 제안 화면은 열지 않는다.
    expect(env.path, '/');
    expect(env.launcher.opened, isEmpty);
    expect(find.text('회고를 저장했어요.'), findsOneWidget);
  });

  testWidgets('new proposal saves with want-again true and opens F1 with the '
      'counterpart as recipient', (tester) async {
    final env = await pumpRetro(
      tester,
      collab: settledCollaboration(
        role: CollaborationRole.commissioner,
        name: '서윤의 작은 취향',
        photoUrl: 'https://picsum.photos/seed/seoyun/200',
      ),
    );

    await _tap(tester, _newProposal);

    expect(env.repo.saves.single.input.wantAgain, isTrue);
    expect(env.launcher.calls, [
      (
        kind: 'offer',
        id: 'creator-1',
        name: '서윤의 작은 취향',
        photoUrl: 'https://picsum.photos/seed/seoyun/200',
      ),
    ]);
  });

  testWidgets('a brand new proposal opens the brand F1 for the creator', (
    tester,
  ) async {
    final env = await pumpRetro(
      tester,
      collab: settledCollaboration(
        role: CollaborationRole.commissioner,
        kind: CollaborationKind.brandContract,
        name: '서윤의 작은 취향',
      ),
    );

    await _tap(tester, _newProposal);

    expect(env.launcher.calls.single.kind, 'brand');
    expect(env.launcher.calls.single.id, 'creator-1');
  });

  testWidgets('a creator new proposal toward a store opens F6 for that store', (
    tester,
  ) async {
    final repo = FakeRetrospectiveRepository(
      newProposal: const NewProposalTarget(
        screen: NewProposalScreen.f6,
        recipientKind: CounterpartKind.store,
        recipientId: 'store-9',
      ),
    );
    final env = await pumpRetro(tester, repo: repo);

    await _tap(tester, _newProposal);

    expect(env.launcher.opened, ['store:store-9']);
    expect(repo.saves.single.input.wantAgain, isTrue);
  });

  testWidgets('a creator new proposal toward a brand goes to the keep list '
      'with the like hint', (tester) async {
    final repo = FakeRetrospectiveRepository(
      newProposal: const NewProposalTarget(
        screen: NewProposalScreen.keep,
        recipientKind: CounterpartKind.brand,
        recipientId: 'brand-1',
        campaignId: 'campaign-2',
      ),
    );
    final env = await pumpRetro(
      tester,
      repo: repo,
      collab: settledCollaboration(
        kind: CollaborationKind.brandContract,
        name: '결 리빙',
      ),
    );

    await _tap(tester, _newProposal);

    expect(repo.saves.single.input.wantAgain, isTrue);
    expect(env.path, '/keep');
    expect(find.text('브랜드에게는 보관함에서 관심을 보내 다시 시작할 수 있어요.'), findsOneWidget);
    expect(env.launcher.opened, isEmpty);
  });

  testWidgets('new proposal falls back to the keep list when no proposal can '
      'be sent', (tester) async {
    final repo = FakeRetrospectiveRepository(newProposal: null);
    final env = await pumpRetro(tester, repo: repo);

    await _tap(tester, _newProposal);

    expect(repo.saves, hasLength(1));
    expect(env.path, '/keep');
    expect(find.text('지금은 새 제안을 보낼 수 없어요. 보관함에 남겨 둘게요.'), findsOneWidget);
    expect(env.launcher.opened, isEmpty);
  });

  testWidgets('passes no retrospective value to the proposal screen', (
    tester,
  ) async {
    final env = await pumpRetro(
      tester,
      collab: settledCollaboration(
        role: CollaborationRole.commissioner,
        name: '서윤의 작은 취향',
      ),
    );
    await _tap(tester, find.text('일정 준수'));
    await _tap(tester, find.text('다음 희망 제작비'));
    await tester.enterText(find.byType(EditableText), '400000');
    await _tap(tester, find.text('저장'));

    await _tap(tester, _newProposal);

    // 제안 화면에는 받는 사람(번호, 이름, 사진)만 간다. 고른 항목과 날짜, 희망 제작비는 저장에만 쓴다.
    expect(env.repo.saves.single.input.nextHopeFee, 400000);
    expect(env.repo.saves.single.input.goodPoints, [RetroChip.onSchedule]);
    expect(env.launcher.calls.single, (
      kind: 'offer',
      id: 'creator-1',
      name: '서윤의 작은 취향',
      photoUrl: null,
    ));
  });

  testWidgets('loads a saved retrospective for editing', (tester) async {
    final env = await pumpRetro(
      tester,
      repo: FakeRetrospectiveRepository(mine: savedRetrospective()),
      collab: settledCollaboration(hasMine: true),
    );

    expect(_chipColor(tester, '촬영 방식의 자유'), CoraColors.light.notifyTabSelected);
    expect(_chipColor(tester, '빠른 피드백'), CoraColors.light.notifyTabSelected);
    expect(_chipColor(tester, '정확한 제품 정보'), CoraColors.light.surface);
    expect(_chipColor(tester, '배송 기간'), CoraColors.light.notifyTabSelected);
    expect(find.text('12월 1일부터'), findsOneWidget);
    expect(find.text('40만 원'), findsOneWidget);
    // 고른 `잘 맞았던 점`의 수가 사진 위 동그라미에 보인다.
    expect(find.text('2개'), findsOneWidget);
    expect(find.text('잘 맞은 점'), findsOneWidget);

    // 고칠 때도 같은 두 버튼이다.
    await _tap(tester, find.text('정확한 제품 정보'));
    expect(find.text('3개'), findsOneWidget);
    await _tap(tester, _justOnce);
    expect(env.repo.saves.single.input.goodPoints, [
      RetroChip.freedom,
      RetroChip.fastFeedback,
      RetroChip.accurateInfo,
    ]);
    expect(env.repo.saves.single.input.nextHopeFee, 400000);
  });

  testWidgets('toggling a chip twice clears it', (tester) async {
    await pumpRetro(tester);

    await _tap(tester, find.text('정산 약속'));
    expect(_chipColor(tester, '정산 약속'), CoraColors.light.notifyTabSelected);
    expect(find.text('1개'), findsOneWidget);
    await _tap(tester, find.text('정산 약속'));
    expect(_chipColor(tester, '정산 약속'), CoraColors.light.surface);
    expect(find.text('0개'), findsOneWidget);
  });

  testWidgets('picks the available date from the calendar sheet', (
    tester,
  ) async {
    final env = await pumpRetro(tester);

    await _tap(tester, find.text('다음에 가능한 날'));
    await _tap(tester, find.text('25'));
    await _tap(tester, find.text('저장'));

    expect(find.text('11월 25일부터'), findsOneWidget);
    await _tap(tester, _justOnce);
    expect(
      env.repo.saves.single.input.nextAvailableFrom,
      DateTime(2026, 11, 25),
    );
  });

  testWidgets('refuses a hope fee that is not in 10,000 won steps', (
    tester,
  ) async {
    await pumpRetro(tester);

    await _tap(tester, find.text('다음 희망 제작비'));
    await tester.enterText(find.byType(EditableText), '15000');
    await _tap(tester, find.text('저장'));

    expect(find.textContaining('1만 원 단위로'), findsOneWidget);
    await tester.enterText(find.byType(EditableText), '250000');
    await _tap(tester, find.text('저장'));
    expect(find.text('25만 원'), findsOneWidget);
  });

  testWidgets('shows the server message and stays when saving fails', (
    tester,
  ) async {
    final repo = FakeRetrospectiveRepository()
      ..failSave = const RetrospectiveFailure(
        conflict: true,
        message: '정산이 끝난 뒤에 회고를 남길 수 있어요.',
      );
    final env = await pumpRetro(tester, repo: repo);

    await _tap(tester, _justOnce);

    expect(find.text('정산이 끝난 뒤에 회고를 남길 수 있어요.'), findsOneWidget);
    expect(env.path, startsWith('/collaborations/'));
    // 다시 누를 수 있다.
    repo.failSave = null;
    await _tap(tester, _justOnce);
    expect(env.path, '/');
  });

  testWidgets('shows the shared loading and error states', (tester) async {
    final repo = FakeRetrospectiveRepository()..failFetch = true;
    await pumpRetro(tester, repo: repo);

    expect(find.text('회고를 불러오지 못했어요'), findsOneWidget);
    repo.failFetch = false;
    await _tap(tester, find.text('다시 시도'));
    expect(find.text('상대에게 보이지 않는 회고'), findsOneWidget);
    expect(find.text('이번만 할래요'), findsOneWidget);
  });

  testWidgets('closes with the X button', (tester) async {
    final env = await pumpRetro(tester);

    await _tap(tester, find.bySemanticsLabel('닫기'));

    expect(env.path, '/');
    expect(env.repo.saves, isEmpty);
  });

  testWidgets('paints the dark canvas colors', (tester) async {
    await pumpRetro(
      tester,
      theme: coraDarkTheme,
      repo: FakeRetrospectiveRepository(mine: savedRetrospective()),
    );

    // 고른 항목 #33363D, 고르지 않은 항목 #1C1E22, `이번만 할래요` #2A2D33(DarkRetro).
    expect(_chipColor(tester, '촬영 방식의 자유'), const Color(0xFF33363D));
    expect(_chipColor(tester, '정확한 제품 정보'), const Color(0xFF1C1E22));
    expect(_chipColor(tester, '이번만 할래요'), const Color(0xFF2A2D33));
    expect(_chipColor(tester, '새 제안 만들기'), const Color(0xFFC6FF3D));
    // 동그라미 안 글자는 다크에서 #E4FFB0이다.
    final badge = tester.widget<Text>(find.text('2개'));
    expect(badge.style!.color, const Color(0xFFE4FFB0));
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    // 13b 실제 값: 긴 이름(시험 크리에이터 케이)이 `게시 완료`와 한 줄에 놓여 낱글자로 꺾이고, 머리의 안내가 `…`로 잘렸다.
    await pumpRetro(
      tester,
      smallPhoneLargeText: true,
      collab: settledCollaboration(name: '시험 크리에이터 케이'),
      repo: FakeRetrospectiveRepository(mine: savedRetrospective()),
    );

    expect(tester.takeException(), isNull);
    expect(find.text('새 제안 만들기'), findsOneWidget);

    // 머리의 안내는 잘리지 않고 다 보인다.
    final note = tester.renderObject<RenderParagraph>(
      find.text('상대에게 보이지 않는 회고'),
    );
    expect(note.didExceedMaxLines, isFalse);

    // 이름은 `게시 완료`와 겹치지 않는다: 글자가 크면 `게시 완료`가 이름 아래로 내려간다.
    final name = tester.getRect(find.text('시험 크리에이터 케이'));
    final published = tester.getRect(find.text('게시 완료'));
    expect(published.top, greaterThanOrEqualTo(name.bottom));
  });
}

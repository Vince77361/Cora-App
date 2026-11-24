import 'dart:async';

import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import 'fake_keep_repository.dart';
import 'keep_harness.dart';

Finder get _greeting => find.text('재협업 메시지 만들기');

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

/// 버튼 글자 바로 위 알약의 바탕색.
Color? _pillColor(WidgetTester tester, String label, {int index = 0}) {
  final box = tester.widget<DecoratedBox>(
    find
        .ancestor(
          of: find.text(label).at(index),
          matching: find.byType(DecoratedBox),
        )
        .first,
  );
  return (box.decoration as BoxDecoration).color;
}

Color? _textColor(WidgetTester tester, String label, {int index = 0}) =>
    tester.widget<Text>(find.text(label).at(index)).style!.color;

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the heading, the role title and the three tabs', (
    tester,
  ) async {
    await pumpKeep(tester);

    expect(find.text('보관함'), findsOneWidget);
    expect(find.text('다시 만나고 싶은 브랜드'), findsOneWidget);
    expect(find.text('일정이나 예산 때문에 무산된 상대도 여기에 남아요.'), findsOneWidget);
    expect(find.text('전체'), findsOneWidget);
    expect(find.text('완료한 협업'), findsOneWidget);
    expect(find.text('무산된 상대'), findsOneWidget);
  });

  testWidgets('titles the list for the creators a brand or store meets again', (
    tester,
  ) async {
    await pumpKeep(tester, role: UserRole.store);

    expect(find.text('다시 만나고 싶은 크리에이터'), findsOneWidget);
    expect(find.text('다시 만나고 싶은 브랜드'), findsNothing);
  });

  testWidgets('shows each entry the way the canvas does', (tester) async {
    await pumpKeep(tester);

    expect(find.text('모아 스튜디오'), findsOneWidget);
    expect(find.text('협업 완료, 비공개 회고 저장됨'), findsOneWidget);
    expect(find.text('결 리빙'), findsOneWidget);
    expect(find.text('일정이 맞지 않아 무산'), findsOneWidget);
    expect(find.text('오늘의 잔'), findsOneWidget);
    expect(find.text('예산이 맞지 않아 무산'), findsOneWidget);
    expect(find.textContaining('가능한 날'), findsNWidgets(3));
    expect(find.textContaining('12월 1일 이후'), findsNWidgets(2));
    expect(find.textContaining('12월 15일 이후'), findsOneWidget);
    expect(find.textContaining('40만 원'), findsNWidgets(2));
    expect(find.textContaining('25만 원'), findsOneWidget);
    expect(_greeting, findsNWidgets(3));
    // 사진이 없는 줄은 이름 첫 글자를 얹는다.
    expect(find.text('결'), findsOneWidget);
    expect(find.text('오'), findsOneWidget);
  });

  testWidgets('shows 아직 없어요 for a missing date or fee', (tester) async {
    final entry = keepEntry();
    final bare = KeepEntry(
      id: entry.id,
      collaborationId: entry.collaborationId,
      kind: KeepKind.dropped,
      dropReason: KeepDropReason.direction,
      counterpart: entry.counterpart,
      endedAt: entry.endedAt,
      conversationId: entry.conversationId,
    );
    await pumpKeep(tester, repo: FakeKeepRepository(entries: [bare]));

    expect(find.text('방향이 달라 무산'), findsOneWidget);
    expect(find.textContaining('아직 없어요'), findsNWidgets(2));
  });

  testWidgets('shows the shared empty state for an empty keep list', (
    tester,
  ) async {
    await pumpKeep(tester, repo: FakeKeepRepository(entries: []));

    expect(find.text('아직 보관한 상대가 없어요. 협업이 끝나면 여기에 모여요.'), findsOneWidget);
    // 빈 목록에는 버튼이 없다.
    expect(find.text('다시 시도'), findsNothing);
    expect(_greeting, findsNothing);
  });

  testWidgets('shows the shared error state and loads again on retry', (
    tester,
  ) async {
    final repo = FakeKeepRepository()..failFetch = true;
    await pumpKeep(tester, repo: repo);

    expect(find.text('보관함을 불러오지 못했어요'), findsOneWidget);
    repo.failFetch = false;
    await _tap(tester, find.text('다시 시도'));
    expect(find.text('모아 스튜디오'), findsOneWidget);
  });

  testWidgets('filters entries by the three tabs', (tester) async {
    final repo = FakeKeepRepository(
      entries: [
        keepEntry(id: 'k1', name: '다시 만날 곳'),
        // `이번만 할래요`로 저장한 완료 줄은 전체에서 빠진다.
        keepEntry(id: 'k2', name: '이번만 한 곳', wantAgain: false),
        keepEntry(
          id: 'k3',
          name: '무산된 곳',
          kind: KeepKind.dropped,
          dropReason: KeepDropReason.schedule,
          hasRetrospective: false,
          wantAgain: null,
        ),
      ],
    );
    await pumpKeep(tester, repo: repo);

    expect(find.text('다시 만날 곳'), findsOneWidget);
    expect(find.text('이번만 한 곳'), findsNothing);
    expect(find.text('무산된 곳'), findsOneWidget);

    await _tap(tester, find.text('완료한 협업'));
    expect(find.text('다시 만날 곳'), findsOneWidget);
    expect(find.text('이번만 한 곳'), findsOneWidget);
    expect(find.text('무산된 곳'), findsNothing);

    await _tap(tester, find.text('무산된 상대'));
    expect(find.text('다시 만날 곳'), findsNothing);
    expect(find.text('무산된 곳'), findsOneWidget);
    expect(repo.fetchedTabs, [KeepTab.all, KeepTab.completed, KeepTab.dropped]);
  });

  testWidgets('edits the available date and hope fee from the sheet', (
    tester,
  ) async {
    final repo = FakeKeepRepository(entries: [keepEntry()]);
    await pumpKeep(tester, repo: repo);

    await _tap(tester, find.text('모아 스튜디오'));
    // 시트의 제목은 상대 이름이고, 처음 값은 줄의 값이다.
    expect(find.text('가능한 날'), findsWidgets);
    expect(find.text('12월 1일 이후'), findsWidgets);
    await tester.enterText(
      find.byKey(const ValueKey('keepEdit.fee')),
      '500000',
    );
    await _tap(tester, find.byKey(const ValueKey('keepEdit.date')));
    await _tap(tester, find.text('저장').last);
    await _tap(tester, find.text('저장'));

    final update = repo.updates.single;
    expect(update.id, 'keep-1');
    expect(update.hopeFee, 500000);
    expect(update.availableFrom, DateTime(2026, 12, 1));
    expect(find.textContaining('50만 원'), findsOneWidget);
  });

  testWidgets('clears the fee when the field is emptied', (tester) async {
    final repo = FakeKeepRepository(entries: [keepEntry()]);
    await pumpKeep(tester, repo: repo);

    await _tap(tester, find.text('모아 스튜디오'));
    await tester.enterText(find.byKey(const ValueKey('keepEdit.fee')), '');
    await _tap(tester, find.text('저장'));

    expect(repo.updates.single.hopeFee, isNull);
    expect(find.textContaining('아직 없어요'), findsOneWidget);
  });

  testWidgets('refuses a fee outside the 10,000 won steps in the sheet', (
    tester,
  ) async {
    final repo = FakeKeepRepository(entries: [keepEntry()]);
    await pumpKeep(tester, repo: repo);

    await _tap(tester, find.text('모아 스튜디오'));
    await tester.enterText(find.byKey(const ValueKey('keepEdit.fee')), '15000');
    await _tap(tester, find.text('저장'));

    expect(find.textContaining('1만 원 단위로'), findsOneWidget);
    expect(repo.updates, isEmpty);
  });

  testWidgets('the greeting opens the conversation with the text in the '
      'composer and sends nothing', (tester) async {
    final env = await pumpKeep(
      tester,
      repo: FakeKeepRepository(entries: [keepEntry()]),
    );

    await _tap(tester, _greeting);

    expect(env.repo.greetings, ['keep-1']);
    expect(env.path, '/chats/conv-1');
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller!.text, env.repo.greetingText);
    // 보내는 것은 사용자의 일이다.
    expect(env.chat.sends, isEmpty);
  });

  testWidgets('the greeting button is off for a closed conversation', (
    tester,
  ) async {
    final env = await pumpKeep(
      tester,
      repo: FakeKeepRepository(entries: [keepEntry(canMakeGreeting: false)]),
    );

    expect(find.text('대화가 종료된 상대예요.'), findsOneWidget);
    await tester.tap(_greeting, warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(env.repo.greetings, isEmpty);
    expect(env.path, '/keep');
  });

  testWidgets('says so when today is used up', (tester) async {
    final repo = FakeKeepRepository(entries: [keepEntry()])
      ..failGreeting = const KeepFailure(rateLimited: true);
    final env = await pumpKeep(tester, repo: repo);

    await _tap(tester, _greeting);

    expect(find.text('오늘은 더 만들 수 없어요.'), findsOneWidget);
    expect(env.path, '/keep');
  });

  testWidgets('shows the server message when the conversation closed', (
    tester,
  ) async {
    final repo = FakeKeepRepository(entries: [keepEntry()])
      ..failGreeting = const KeepFailure(
        conflict: true,
        message: '대화가 종료돼 메시지를 만들 수 없어요.',
      );
    await pumpKeep(tester, repo: repo);

    await _tap(tester, _greeting);

    expect(find.text('대화가 종료돼 메시지를 만들 수 없어요.'), findsOneWidget);
  });

  testWidgets('shows a plain message when making the greeting fails', (
    tester,
  ) async {
    final repo = FakeKeepRepository(entries: [keepEntry()])
      ..failGreeting = const KeepFailure(conflict: true);
    final env = await pumpKeep(tester, repo: repo);

    await _tap(tester, _greeting);

    expect(find.text('메시지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    expect(env.path, '/keep');
  });

  testWidgets('shows contract and next-step buttons only when available', (
    tester,
  ) async {
    final env = await pumpKeep(
      tester,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            id: 'a',
            name: '다 있는 곳',
            hasContract: true,
            nextAction: const NextAction(
              kind: NextActionKind.sendOffer,
              targetId: 'creator-7',
            ),
          ),
          keepEntry(id: 'b', name: '아무것도 없는 곳'),
        ],
      ),
    );

    expect(find.text('계약 보기'), findsOneWidget);
    expect(find.text('오퍼 보내기'), findsOneWidget);
    expect(_greeting, findsNWidgets(2));

    await _tap(tester, find.text('계약 보기'));
    expect(env.path, startsWith('/collaborations/'));
    expect(find.textContaining('contract '), findsOneWidget);
  });

  testWidgets('a store owner sends an offer from the next step', (
    tester,
  ) async {
    final env = await pumpKeep(
      tester,
      role: UserRole.store,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            name: '서윤의 작은 취향',
            counterpartKind: CounterpartKind.creator,
            photoUrl: 'https://picsum.photos/seed/s/100',
            nextAction: const NextAction(
              kind: NextActionKind.sendOffer,
              targetId: 'creator-7',
            ),
          ),
        ],
      ),
    );

    await _tap(tester, find.text('오퍼 보내기'));

    expect(env.launcher.calls, [
      (
        kind: 'offer',
        id: 'creator-7',
        name: '서윤의 작은 취향',
        photoUrl: 'https://picsum.photos/seed/s/100',
      ),
    ]);
  });

  testWidgets('a brand sends a like with a proposal from the next step', (
    tester,
  ) async {
    final env = await pumpKeep(
      tester,
      role: UserRole.brand,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            name: '서윤의 작은 취향',
            counterpartKind: CounterpartKind.creator,
            nextAction: const NextAction(
              kind: NextActionKind.likeCreator,
              targetId: 'creator-7',
            ),
          ),
        ],
      ),
    );

    await _tap(tester, find.text('관심 보내기'));

    expect(env.launcher.calls.single.kind, 'brand');
    expect(env.launcher.calls.single.id, 'creator-7');
  });

  testWidgets('a creator applies to a published store from the next step', (
    tester,
  ) async {
    final env = await pumpKeep(
      tester,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            nextAction: const NextAction(
              kind: NextActionKind.applyStore,
              targetId: 'store-9',
            ),
          ),
        ],
      ),
    );

    await _tap(tester, find.text('지원하기'));

    expect(env.browse.applied, ['store-9']);
    expect(find.text('지원했어요. 사장님이 고르면 오퍼가 도착해요.'), findsOneWidget);
  });

  testWidgets('a creator sends a like to a brand campaign from the next step', (
    tester,
  ) async {
    final env = await pumpKeep(
      tester,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            counterpartKind: CounterpartKind.brand,
            nextAction: const NextAction(
              kind: NextActionKind.likeCampaign,
              targetId: 'campaign-2',
            ),
          ),
        ],
      ),
    );

    await _tap(tester, find.text('관심 보내기'));

    expect(
      env.discovery.decisions.single.target,
      DiscoveryTarget.campaign('campaign-2'),
    );
    expect(env.discovery.decisions.single.outcome, SwipeOutcome.like);
    expect(find.text('관심을 보냈어요. 상대도 고르면 알려드려요.'), findsOneWidget);
  });

  testWidgets('says so when the next step fails', (tester) async {
    final env = await pumpKeep(
      tester,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            nextAction: const NextAction(
              kind: NextActionKind.applyStore,
              targetId: 'store-9',
            ),
          ),
        ],
      ),
    );
    env.browse.failApply = true;

    await _tap(tester, find.text('지원하기'));

    expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
  });

  testWidgets('paints the dark canvas colors', (tester) async {
    await pumpKeep(tester, theme: coraDarkTheme);

    // 완료한 줄의 버튼은 밝은 회색 바탕(#F2F3F5)에 #0F1012 글자, 무산된 줄은 #0F1012 바탕에 #F2F3F5 글자다(DarkNKeepList).
    expect(_pillColor(tester, '재협업 메시지 만들기'), const Color(0xFFF2F3F5));
    expect(_textColor(tester, '재협업 메시지 만들기'), const Color(0xFF0F1012));
    expect(
      _pillColor(tester, '재협업 메시지 만들기', index: 1),
      const Color(0xFF0F1012),
    );
    expect(
      _textColor(tester, '재협업 메시지 만들기', index: 1),
      const Color(0xFFF2F3F5),
    );
    // 고른 탭은 #F2F3F5 바탕에 #0F1012 글자, 나머지는 #1C1E22 바탕이다.
    expect(_pillColor(tester, '전체'), const Color(0xFFF2F3F5));
    expect(_textColor(tester, '전체'), const Color(0xFF0F1012));
    expect(_pillColor(tester, '완료한 협업'), const Color(0xFF1C1E22));
  });

  testWidgets('paints the light canvas colors', (tester) async {
    await pumpKeep(tester);

    expect(_pillColor(tester, '재협업 메시지 만들기'), CoraColors.light.surfaceMuted);
    expect(
      _pillColor(tester, '재협업 메시지 만들기', index: 1),
      const Color(0xFFFFFFFF),
    );
    expect(_pillColor(tester, '전체'), const Color(0xFFE3E5E9));
    expect(_pillColor(tester, '완료한 협업'), const Color(0xFFF8F9FA));
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await pumpKeep(
      tester,
      smallPhoneLargeText: true,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            hasContract: true,
            nextAction: const NextAction(
              kind: NextActionKind.sendOffer,
              targetId: 'c',
            ),
          ),
          keepEntry(id: 'k2', canMakeGreeting: false),
        ],
      ),
    );

    expect(tester.takeException(), isNull);
    expect(find.text('보관함'), findsOneWidget);
  });

  testWidgets('shows no role title while the role is still being read', (
    tester,
  ) async {
    await pumpKeep(tester, roleLoading: true);

    expect(find.text('다시 만나고 싶은 브랜드'), findsNothing);
    expect(find.text('다시 만나고 싶은 크리에이터'), findsNothing);
    expect(find.text('보관함'), findsOneWidget);
    expect(find.text('모아 스튜디오'), findsOneWidget);
  });

  testWidgets(
    'a second tap on the offer button does not stack another screen',
    (tester) async {
      final launcher = FakeProposalLauncher()..gate = Completer<void>();
      final env = await pumpKeep(
        tester,
        role: UserRole.store,
        launcher: launcher,
        repo: FakeKeepRepository(
          entries: [
            keepEntry(
              counterpartKind: CounterpartKind.creator,
              nextAction: const NextAction(
                kind: NextActionKind.sendOffer,
                targetId: 'creator-7',
              ),
            ),
          ],
        ),
      );

      await tester.ensureVisible(find.text('오퍼 보내기'));
      await tester.tap(find.text('오퍼 보내기'));
      await tester.pump();
      await tester.tap(find.text('오퍼 보내기'));
      await tester.pump();
      expect(env.launcher.calls, hasLength(1));

      // 제안 화면을 닫고 돌아오면 다시 누를 수 있다.
      launcher.gate!.complete();
      await tester.pumpAndSettle();
      await tester.tap(find.text('오퍼 보내기'));
      await tester.pumpAndSettle();
      expect(env.launcher.calls, hasLength(2));
    },
  );

  testWidgets('a second tap on the like button does not stack another screen', (
    tester,
  ) async {
    final launcher = FakeProposalLauncher()..gate = Completer<void>();
    final env = await pumpKeep(
      tester,
      role: UserRole.brand,
      launcher: launcher,
      repo: FakeKeepRepository(
        entries: [
          keepEntry(
            counterpartKind: CounterpartKind.creator,
            nextAction: const NextAction(
              kind: NextActionKind.likeCreator,
              targetId: 'creator-8',
            ),
          ),
        ],
      ),
    );

    await tester.ensureVisible(find.text('관심 보내기'));
    await tester.tap(find.text('관심 보내기'));
    await tester.pump();
    await tester.tap(find.text('관심 보내기'));
    await tester.pump();

    expect(env.launcher.calls, hasLength(1));
    launcher.gate!.complete();
    await tester.pumpAndSettle();
  });
}

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/draft_comment.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/draft_version.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import 'draft_fixtures.dart';
import 'review_harness.dart';

const _brand = CollaborationRole.commissioner;
const _creator = CollaborationRole.creator;

Finder get _approve => find.bySemanticsLabel('이 판본(v2) 게시 승인');
Finder get _adSwitch => find.bySemanticsLabel('광고 표시를 확인했어요');

ReviewRig _rigWith(DraftVersion version, {DraftOverview? overview}) {
  final rig = ReviewRig();
  rig.repo.versions[version.id] = version;
  if (overview != null) rig.repo.overview = overview;
  return rig;
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('labels the approve button with the version being viewed', (
    tester,
  ) async {
    await pumpReview(tester, role: _brand);
    expect(_approve, findsOneWidget);
  });

  testWidgets('keeps the approve button off until both sides confirm', (
    tester,
  ) async {
    final rig = _rigWith(draftVersion(creatorAd: true));
    await pumpReview(tester, rig: rig, role: _brand);

    expect(
      tester.getSemantics(_approve),
      isSemantics(isButton: true, isEnabled: false, hasTapAction: false),
    );
    expect(find.text('양쪽 모두 광고 표시를 확인하면 누를 수 있어요.'), findsOneWidget);
    await tester.tap(_approve, warnIfMissed: false);
    await tester.pump();
    expect(rig.repo.approveCalls, isEmpty);

    // 브랜드도 켜면 양쪽이 확인해 눌린다.
    await tester.tap(_adSwitch);
    await tester.pumpAndSettle();
    expect(rig.repo.adCalls.single, (draftId: 'draft-2', confirmed: true));
    expect(find.text('양쪽 모두 광고 표시를 확인하면 누를 수 있어요.'), findsNothing);
    expect(
      tester.getSemantics(_approve),
      isSemantics(isButton: true, isEnabled: true, hasTapAction: true),
    );
  });

  testWidgets('shows my switch state and the status of the other side', (
    tester,
  ) async {
    // 브랜드가 보면 크리에이터 상태가 옆에 나온다.
    final brand = _rigWith(draftVersion(creatorAd: true));
    await pumpReview(tester, rig: brand, role: _brand);
    expect(find.text('크리에이터도 확인했어요'), findsOneWidget);
    expect(
      tester.getSemantics(_adSwitch),
      isSemantics(
        isButton: true,
        hasToggledState: true,
        isToggled: false,
        hasTapAction: true,
        isEnabled: true,
        hasEnabledState: true,
      ),
    );

    // 크리에이터가 보면 브랜드 상태다. 내 쪽은 이미 켜져 있다.
    final creator = _rigWith(draftVersion(creatorAd: true));
    await pumpReview(tester, rig: creator, role: _creator);
    expect(find.text('브랜드는 아직 확인 전이에요'), findsOneWidget);
    expect(
      tester.getSemantics(_adSwitch),
      isSemantics(
        isButton: true,
        hasToggledState: true,
        isToggled: true,
        hasTapAction: true,
        isEnabled: true,
        hasEnabledState: true,
      ),
    );

    await tester.tap(_adSwitch);
    await tester.pumpAndSettle();
    expect(creator.repo.adCalls.single, (draftId: 'draft-2', confirmed: false));
  });

  testWidgets(
    'approving sends the viewed version number and shows the approved file code',
    (tester) async {
      final rig = _rigWith(
        draftVersion(creatorAd: true, brandAd: true, canApprove: true),
      );
      await pumpReview(tester, rig: rig, role: _brand);

      await tester.tap(_approve);
      await tester.pumpAndSettle();

      expect(rig.repo.approveCalls.single, (draftId: 'draft-2', version: 2));
      expect(find.text('판본 v2 · 파일 #A12의 게시가 승인됐어요.'), findsOneWidget);
      expect(_approve, findsNothing);
      expect(_adSwitch, findsNothing, reason: 'nothing left to confirm');
      expect(
        find.byType(TextField),
        findsNothing,
        reason: 'no comments after approval',
      );
    },
  );

  testWidgets('lists every approved file code of a multi-piece draft', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(pieces: 2);
    rig.repo.versions['draft-2'] = draftVersion(
      pieces: [
        videoPiece(code: 'A12'),
        videoPiece(index: 2, code: 'A13', url: 'https://files.test/p2.mp4'),
      ],
      creatorAd: true,
      brandAd: true,
      approvedAt: DateTime.utc(2026, 11, 23, 6),
      approvedCodes: ['A12', 'A13'],
      canComment: false,
      canConfirmAd: false,
    );
    await pumpReview(tester, rig: rig, role: _brand);
    expect(find.text('판본 v2 · 파일 #A12, #A13의 게시가 승인됐어요.'), findsOneWidget);
  });

  testWidgets('the creator sees the waiting text instead of approve', (
    tester,
  ) async {
    await pumpReview(tester, role: _creator);

    expect(find.text('브랜드의 게시 승인을 기다리고 있어요.'), findsOneWidget);
    expect(_approve, findsNothing);
  });

  testWidgets(
    'after approval the creator is asked to publish and submit the link',
    (tester) async {
      final rig = _rigWith(
        draftVersion(
          creatorAd: true,
          brandAd: true,
          approvedAt: DateTime.utc(2026, 11, 23, 6),
          approvedCodes: ['A12'],
          canComment: false,
          canConfirmAd: false,
        ),
      );
      await pumpReview(tester, rig: rig, role: _creator);

      expect(find.text('판본 v2 · 파일 #A12의 게시가 승인됐어요.'), findsOneWidget);
      expect(find.text('게시하고 링크를 제출해 주세요.'), findsOneWidget);
      expect(find.text('브랜드의 게시 승인을 기다리고 있어요.'), findsNothing);

      await tester.tap(find.text('게시 링크 제출하기'));
      await tester.pumpAndSettle();
      expect(find.text('submit-page'), findsOneWidget);
    },
  );

  testWidgets('the brand sees no link button after approval', (tester) async {
    final rig = _rigWith(
      draftVersion(
        creatorAd: true,
        brandAd: true,
        approvedAt: DateTime.utc(2026, 11, 23, 6),
        approvedCodes: ['A12'],
        canComment: false,
        canConfirmAd: false,
      ),
    );
    await pumpReview(tester, rig: rig, role: _brand);
    expect(find.text('판본 v2 · 파일 #A12의 게시가 승인됐어요.'), findsOneWidget);
    expect(find.text('게시 링크 제출하기'), findsNothing);
    expect(find.text('게시하고 링크를 제출해 주세요.'), findsNothing);
  });

  testWidgets('shows the stale version state and opens the latest version', (
    tester,
  ) async {
    final rig = _rigWith(
      draftVersion(creatorAd: true, brandAd: true, canApprove: true),
    );
    rig.repo.versions['draft-3'] = draftVersion(
      id: 'draft-3',
      version: 3,
      pieces: [videoPiece(code: 'A15', url: 'https://files.test/v3.mp4')],
    );
    rig.repo.staleOnApprove = const StaleDraftVersion(
      latestVersion: 3,
      latestDraftId: 'draft-3',
    );
    await pumpReview(tester, rig: rig, role: _brand);

    await tester.tap(_approve);
    await tester.pumpAndSettle();

    expect(find.text('이전 판본이라 승인할 수 없어요'), findsOneWidget);
    expect(
      find.text('크리에이터가 판본 v3을 올렸어요. 새 판본을 확인한 뒤 승인해 주세요.'),
      findsOneWidget,
    );
    expect(rig.repo.approveCalls.single, (draftId: 'draft-2', version: 2));

    await tester.tap(find.text('판본 v3 보기'));
    await tester.pumpAndSettle();

    expect(rig.repo.fetchedVersionIds.last, 'draft-3');
    expect(find.text('영상 v3 · 파일 #A15 검토'), findsOneWidget);
    expect(find.text('이전 판본이라 승인할 수 없어요'), findsNothing);
    expect(find.bySemanticsLabel('이 판본(v3) 게시 승인'), findsOneWidget);
  });

  testWidgets('a refused approval shows the server message', (tester) async {
    final rig = _rigWith(
      draftVersion(creatorAd: true, brandAd: true, canApprove: true),
    );
    rig.repo.failDraftAction = const ProductionFailure(
      conflict: true,
      message: '이미 게시를 승인했어요.',
    );
    await pumpReview(tester, rig: rig, role: _brand);

    await tester.tap(_approve);
    await tester.pumpAndSettle();

    expect(find.text('이미 게시를 승인했어요.'), findsOneWidget);
  });

  testWidgets('an approval refused as already approved refreshes the screen '
      'to the latest state', (tester) async {
    final rig = _rigWith(
      draftVersion(creatorAd: true, brandAd: true, canApprove: true),
    );
    rig.repo.failDraftAction = const ProductionFailure(
      conflict: true,
      message: '이미 게시를 승인했어요.',
    );
    await pumpReview(tester, rig: rig, role: _brand);
    expect(_approve, findsOneWidget);
    final versionReads = rig.repo.versionFetchCount;
    final overviewReads = rig.repo.overviewFetchCount;

    // 그사이 다른 판본이 승인돼 이 판본은 이제 지난 판본이다. 서버는 `STALE_VERSION`이 아니라 `이미 승인` 문구를 준다.
    rig.repo.versions['draft-2'] = draftVersion(
      isLatest: false,
      canApprove: false,
    );
    await tester.tap(_approve);
    await tester.pumpAndSettle();

    // 문구는 그대로 보이고, 낡은 승인 버튼은 최신 상태로 맞춰져 사라진다.
    expect(find.text('이미 게시를 승인했어요.'), findsOneWidget);
    expect(rig.repo.versionFetchCount, versionReads + 1);
    expect(rig.repo.overviewFetchCount, overviewReads + 1);
    expect(_approve, findsNothing);
  });

  testWidgets('older versions have no switch and no approve button', (
    tester,
  ) async {
    final rig = _rigWith(
      draftVersion(
        id: 'draft-1',
        version: 1,
        isLatest: false,
        pieces: [videoPiece(code: 'A07')],
      ),
    );
    await pumpReview(
      tester,
      rig: rig,
      role: _brand,
      path: '/collaborations/$draftCollabId/drafts/draft-1',
    );
    expect(_adSwitch, findsNothing);
    expect(find.bySemanticsLabel('이 판본(v1) 게시 승인'), findsNothing);
  });

  testWidgets(
    'keeps the allow-extra button above the fixed bottom bar at the end of a long page',
    (tester) async {
      final rig = ReviewRig();
      rig.repo.overview = draftOverview(canAllowExtra: true);
      rig.repo.versions['draft-2'] = draftVersion(
        comments: [
          for (var i = 0; i < 12; i++)
            DraftComment(
              id: 'many-$i',
              authorName: '모아 스튜디오',
              authorRole: CollaborationRole.commissioner,
              createdAt: DateTime.utc(2026, 11, 22, 1, i),
              mine: true,
              anchor: Anchor.second(1, i + 1),
              text: '댓글 ${i + 1}',
            ),
        ],
      );
      await pumpReview(tester, rig: rig, role: _brand);

      await tester.drag(
        find.byType(SingleChildScrollView).first,
        const Offset(0, -3000),
      );
      await tester.pumpAndSettle();

      final button = tester.getRect(find.text('수정 한 번 더 허용'));
      final bar = tester.getRect(find.text('광고 표시를 확인했어요'));
      expect(button.bottom, lessThanOrEqualTo(bar.top));
    },
  );

  testWidgets('shows the exhausted message and the brand allow-extra action', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(
      exhausted: true,
      canUpload: false,
      canAllowExtra: true,
    );
    await pumpReview(tester, rig: rig, role: _brand);

    expect(find.text('수정 한 번 더 허용'), findsOneWidget);
    await tester.tap(find.text('수정 한 번 더 허용'));
    await tester.pumpAndSettle();
    expect(
      find.text('크리에이터가 초안을 한 번 더 올릴 수 있어요. 제작비는 바뀌지 않아요.'),
      findsOneWidget,
    );

    await tester.tap(find.text('취소'));
    await tester.pumpAndSettle();
    expect(rig.repo.allowExtraCalls, 0);

    await tester.tap(find.text('수정 한 번 더 허용'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('허용하기'));
    await tester.pumpAndSettle();
    expect(rig.repo.allowExtraCalls, 1);
    expect(find.text('수정 한 번 더 허용'), findsNothing);
  });

  testWidgets(
    'the creator sees the exhausted message with the new-version button off',
    (tester) async {
      final rig = ReviewRig();
      rig.repo.overview = draftOverview(exhausted: true, canUpload: false);
      await pumpReview(tester, rig: rig, role: _creator);

      expect(
        find.text('합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.'),
        findsOneWidget,
      );
      expect(
        tester.getSemantics(find.bySemanticsLabel('새 버전 올리기')),
        isSemantics(isButton: true, isEnabled: false, hasTapAction: false),
      );
    },
  );

  testWidgets('the creator can open the upload page for a new version', (
    tester,
  ) async {
    await pumpReview(tester, role: _creator);
    await tester.ensureVisible(find.text('새 버전 올리기'));
    await tester.tap(find.text('새 버전 올리기'));
    await tester.pumpAndSettle();
    expect(find.text('upload-page'), findsOneWidget);
  });

  testWidgets(
    'hides the exhausted message and the upload button once approved',
    (tester) async {
      final rig = ReviewRig();
      rig.repo.overview = draftOverview(exhausted: true, canUpload: false);
      rig.repo.versions['draft-2'] = draftVersion(
        creatorAd: true,
        brandAd: true,
        approvedAt: DateTime.utc(2026, 11, 23, 6),
        approvedCodes: ['A12'],
        canComment: false,
        canConfirmAd: false,
      );
      await pumpReview(tester, rig: rig, role: _creator);
      expect(
        find.text('합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.'),
        findsNothing,
      );
      expect(find.text('새 버전 올리기'), findsNothing);
    },
  );

  testWidgets('does not overflow at 1.3x text scale in the approval states', (
    tester,
  ) async {
    final rig = _rigWith(
      draftVersion(creatorAd: true, brandAd: true, canApprove: true),
    );
    await pumpReview(
      tester,
      rig: rig,
      role: _brand,
      largeText: true,
      theme: coraDarkTheme,
    );
    expect(tester.takeException(), isNull);
    await tester.tap(_approve);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}

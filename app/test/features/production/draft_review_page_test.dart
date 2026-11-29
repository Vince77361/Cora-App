import 'dart:async';

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/draft_comment.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/draft_arrival.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import 'draft_fixtures.dart';
import 'review_harness.dart';

DraftComment _extra({
  int second = 8,
  String id = 'x1',
  String text = '같은 초 댓글',
}) => DraftComment(
  id: id,
  authorName: '나',
  authorRole: CollaborationRole.creator,
  createdAt: DateTime.utc(2026, 11, 22, 4),
  mine: true,
  anchor: Anchor.second(1, second),
  text: text,
);

Finder get _field => find.byType(TextField);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('titles the review by format, version and file code', (
    tester,
  ) async {
    await pumpReview(tester);
    expect(find.text('영상 v2 · 파일 #A12 검토'), findsOneWidget);
  });

  testWidgets('titles card news and blog reviews by their own first word', (
    tester,
  ) async {
    final card = ReviewRig();
    card.repo.overview = draftOverview(format: DraftFormat.cardNews);
    card.repo.versions['draft-2'] = draftVersion(
      pieces: [imagesPiece()],
      comments: const [],
    );
    await pumpReview(tester, rig: card);
    expect(find.text('카드뉴스 v2 · 파일 #B07 검토'), findsOneWidget);

    final blog = ReviewRig();
    blog.repo.overview = draftOverview(format: DraftFormat.blog);
    blog.repo.versions['draft-2'] = draftVersion(
      pieces: [blogPiece()],
      comments: const [],
    );
    await pumpReview(tester, rig: blog);
    expect(find.text('글 v2 · 파일 #C03 검토'), findsOneWidget);
  });

  testWidgets('the header follows the file code of the selected piece', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(pieces: 2);
    rig.repo.versions['draft-2'] = draftVersion(
      pieces: [
        videoPiece(code: 'A12'),
        videoPiece(index: 2, code: 'A13', url: 'https://files.test/p2.mp4'),
      ],
      comments: const [],
    );
    await pumpReview(tester, rig: rig);

    expect(find.text('1편'), findsOneWidget);
    expect(find.text('2편'), findsOneWidget);
    expect(find.text('영상 v2 · 파일 #A12 검토'), findsOneWidget);

    await tester.tap(find.text('2편'));
    await tester.pumpAndSettle();

    expect(find.text('영상 v2 · 파일 #A13 검토'), findsOneWidget);
    expect(rig.playback.urls, contains('https://files.test/p2.mp4'));
  });

  testWidgets('shows no piece tabs for a single piece', (tester) async {
    await pumpReview(tester);
    expect(find.text('1편'), findsNothing);
  });

  testWidgets('marks comments on the scrubber and seeks when one is tapped', (
    tester,
  ) async {
    final rig = await pumpReview(tester);

    // 처음에는 첫 댓글이 골라져 있다: 시각 · 작성자와 내용.
    expect(find.text('0:03 · 모아 스튜디오'), findsOneWidget);
    expect(find.text('도입부 손 클로즈업이 좋아요. 그대로 가주세요.'), findsWidgets);

    await tester.tap(find.bySemanticsLabel('0:08 구간 댓글 보기'));
    await tester.pumpAndSettle();

    expect(rig.playback.latest.position, const Duration(seconds: 8));
    expect(rig.playback.latest.playing, isFalse);
    expect(find.text('0:08 · 모아 스튜디오'), findsOneWidget);
  });

  testWidgets('tapping a comment row seeks to its second and pauses', (
    tester,
  ) async {
    final rig = await pumpReview(tester);
    await rig.playback.latest.play();

    await tester.tap(find.text('여기서 제품명을 말로 한 번 더 언급할게요.'));
    await tester.pumpAndSettle();

    expect(rig.playback.latest.position, const Duration(seconds: 18));
    expect(rig.playback.latest.playing, isFalse);
    expect(find.text('0:18 · 나'), findsOneWidget);
  });

  testWidgets(
    'shows one dot with a count when several comments share a second',
    (tester) async {
      final rig = ReviewRig();
      rig.repo.versions['draft-2'] = draftVersion(
        comments: [...sampleComments(), _extra()],
      );
      await pumpReview(tester, rig: rig);

      expect(find.bySemanticsLabel('0:08 구간 댓글 2개 보기'), findsOneWidget);
      expect(find.bySemanticsLabel('0:08 구간 댓글 보기'), findsNothing);
      expect(find.text('2'), findsOneWidget);

      await tester.tap(find.bySemanticsLabel('0:08 구간 댓글 2개 보기'));
      await tester.pumpAndSettle();
      expect(find.text('0:08 · 모아 스튜디오'), findsOneWidget);
      // 한 번 더 누르면 같은 초의 다음 댓글이다.
      await tester.tap(find.bySemanticsLabel('0:08 구간 댓글 2개 보기'));
      await tester.pumpAndSettle();
      expect(find.text('0:08 · 나'), findsOneWidget);
    },
  );

  testWidgets('dragging the bar seeks the video', (tester) async {
    final rig = await pumpReview(tester);
    final bar = find.byKey(const ValueKey('scrubber-track'));
    final box = tester.getRect(bar);

    await tester.tapAt(Offset(box.left + box.width / 2, box.center.dy));
    await tester.pumpAndSettle();

    expect(rig.playback.latest.position.inSeconds, inInclusiveRange(14, 16));
  });

  testWidgets('posts a comment at the paused second', (tester) async {
    final rig = await pumpReview(tester);
    rig.playback.latest.advanceTo(const Duration(seconds: 12));
    await rig.playback.latest.pause();
    await tester.pumpAndSettle();

    expect(find.text('0:12 구간에 댓글 남기기'), findsOneWidget);
    await tester.enterText(_field, '여기 자막 부탁해요');
    await tester.pump();
    await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
    await tester.pumpAndSettle();

    final sent = rig.repo.comments.single;
    expect(sent.draftId, 'draft-2');
    expect(sent.input.anchor, const Anchor.second(1, 12));
    expect(sent.input.text, '여기 자막 부탁해요');
    expect(find.text('여기 자막 부탁해요'), findsWidgets);
    expect(tester.widget<TextField>(_field).controller!.text, isEmpty);
  });

  testWidgets(
    'turns the send button off for an empty or over-300-character comment',
    (tester) async {
      final rig = await pumpReview(tester);

      await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
      await tester.pumpAndSettle();
      expect(rig.repo.comments, isEmpty, reason: 'empty text is not sent');

      await tester.enterText(_field, '가' * 301);
      await tester.pumpAndSettle();
      expect(find.text('300자까지 남길 수 있어요.'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
      await tester.pumpAndSettle();
      expect(rig.repo.comments, isEmpty);

      await tester.enterText(_field, '가' * 300);
      await tester.pumpAndSettle();
      expect(find.text('300자까지 남길 수 있어요.'), findsNothing);
      await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
      await tester.pumpAndSettle();
      expect(rig.repo.comments, hasLength(1));
    },
  );

  testWidgets('a refused comment keeps the text and shows the server message', (
    tester,
  ) async {
    final rig = await pumpReview(tester);
    rig.repo.failDraftAction = const ProductionFailure(
      conflict: true,
      message: '이전 판본에는 댓글을 남길 수 없어요.',
    );
    await tester.enterText(_field, '안녕');
    await tester.pump();
    await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
    await tester.pumpAndSettle();

    expect(find.text('이전 판본에는 댓글을 남길 수 없어요.'), findsOneWidget);
    expect(tester.widget<TextField>(_field).controller!.text, '안녕');
  });

  testWidgets('switches pieces and shows image index comments for card news', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(format: DraftFormat.cardNews);
    rig.repo.versions['draft-2'] = draftVersion(
      pieces: [imagesPiece(count: 3)],
      comments: [
        DraftComment(
          id: 'k1',
          authorName: '모아 스튜디오',
          authorRole: CollaborationRole.commissioner,
          createdAt: DateTime.utc(2026, 11, 22, 1),
          mine: false,
          anchor: const Anchor.cardImage(1, 2),
          text: '두 번째 장 문구를 줄여 주세요.',
        ),
      ],
    );
    await pumpReview(tester, rig: rig);

    expect(find.text('1번째 장에 댓글 남기기'), findsOneWidget);
    expect(find.text('1 / 3'), findsOneWidget);
    expect(find.text('2번째 장'), findsOneWidget, reason: 'comment row place');

    await tester.fling(find.byType(PageView), const Offset(-300, 0), 1000);
    await tester.pumpAndSettle();
    expect(find.text('2번째 장에 댓글 남기기'), findsOneWidget);
    expect(find.text('2 / 3'), findsOneWidget);

    await tester.enterText(_field, '좋아요');
    await tester.pump();
    await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
    await tester.pumpAndSettle();
    expect(rig.repo.comments.single.input.anchor, const Anchor.cardImage(1, 2));

    // 댓글 줄을 누르면 그 장으로 간다.
    await tester.fling(find.byType(PageView), const Offset(300, 0), 1000);
    await tester.pumpAndSettle();
    expect(find.text('1 / 3'), findsOneWidget);
    await tester.tap(find.text('두 번째 장 문구를 줄여 주세요.'));
    await tester.pumpAndSettle();
    expect(find.text('2 / 3'), findsOneWidget);
  });

  testWidgets('blog comments go to the body or to a tapped photo', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(format: DraftFormat.blog);
    rig.repo.versions['draft-2'] = draftVersion(
      pieces: [blogPiece()],
      comments: const [],
    );
    await pumpReview(tester, rig: rig);

    expect(find.textContaining('손목 위에서 하루를 시작하는 방법'), findsOneWidget);
    expect(find.text('본문 전체에 댓글 남기기'), findsOneWidget);

    await tester.ensureVisible(find.bySemanticsLabel('2번째 사진'));
    await tester.tap(find.bySemanticsLabel('2번째 사진'));
    await tester.pumpAndSettle();
    expect(find.text('2번째 사진에 댓글 남기기'), findsOneWidget);

    await tester.enterText(_field, '사진이 어두워요');
    await tester.pump();
    await tester.tap(find.bySemanticsLabel('구간 댓글 남기기'));
    await tester.pumpAndSettle();
    expect(rig.repo.comments.single.input.anchor, const Anchor.blogImage(1, 2));

    await tester.ensureVisible(find.bySemanticsLabel('본문 전체'));
    await tester.tap(find.bySemanticsLabel('본문 전체'));
    await tester.pumpAndSettle();
    expect(find.text('본문 전체에 댓글 남기기'), findsOneWidget);
  });

  testWidgets('older versions are read-only with the past-version banner', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.versions['draft-1'] = draftVersion(
      id: 'draft-1',
      version: 1,
      isLatest: false,
      pieces: [videoPiece(code: 'A07')],
    );
    await pumpReview(
      tester,
      rig: rig,
      path: '/collaborations/$draftCollabId/drafts/draft-1',
    );

    expect(find.text('지난 초안이에요. 댓글은 최신 초안에만 남길 수 있어요.'), findsOneWidget);
    expect(find.text('영상 v1 · 파일 #A07 검토'), findsOneWidget);
    expect(_field, findsNothing);
    // 댓글은 읽을 수 있다.
    expect(find.text('도입부 손 클로즈업이 좋아요. 그대로 가주세요.'), findsWidgets);
  });

  testWidgets('switches versions with the version picker', (tester) async {
    final rig = ReviewRig();
    rig.repo.versions['draft-1'] = draftVersion(
      id: 'draft-1',
      version: 1,
      isLatest: false,
      pieces: [videoPiece(code: 'A07', url: 'https://files.test/v1.mp4')],
    );
    await pumpReview(tester, rig: rig);

    await tester.tap(find.bySemanticsLabel('판본 고르기'));
    await tester.pumpAndSettle();
    expect(find.text('v1'), findsOneWidget);
    await tester.tap(find.text('v1'));
    await tester.pumpAndSettle();

    expect(rig.repo.fetchedVersionIds.last, 'draft-1');
    expect(find.text('영상 v1 · 파일 #A07 검토'), findsOneWidget);
    expect(find.text('지난 초안이에요. 댓글은 최신 초안에만 남길 수 있어요.'), findsOneWidget);
    expect(rig.playback.urls, contains('https://files.test/v1.mp4'));
  });

  testWidgets('refreshes signed urls before they expire', (tester) async {
    final rig = ReviewRig();
    // 주소는 10분 뒤에 만료된다. 5분 전인 5분 뒤에 새로 받는다.
    rig.repo.versions['draft-2'] = draftVersion(
      urlsExpireAt: rig.clock.current.add(const Duration(minutes: 10)),
    );
    await pumpReview(tester, rig: rig);
    expect(rig.repo.versionFetchCount, 1);
    rig.playback.latest.advanceTo(const Duration(seconds: 12));

    rig.repo.versions['draft-2'] = draftVersion(
      urlsExpireAt: rig.clock.current.add(const Duration(minutes: 70)),
      pieces: [videoPiece(url: 'https://files.test/v2-fresh.mp4')],
    );
    await tester.pump(const Duration(minutes: 4));
    expect(rig.repo.versionFetchCount, 1, reason: 'not yet');
    await tester.pump(const Duration(minutes: 1, seconds: 1));
    await tester.pumpAndSettle();

    expect(rig.repo.versionFetchCount, 2);
    expect(rig.playback.urls.last, 'https://files.test/v2-fresh.mp4');
    // 보던 위치를 지키고 멈춘 채 이어진다.
    expect(rig.playback.latest.position, const Duration(seconds: 12));
  });

  testWidgets('swapping the url keeps showing the watched second while the '
      'new player settles', (tester) async {
    final rig = ReviewRig();
    rig.repo.versions['draft-2'] = draftVersion(
      urlsExpireAt: rig.clock.current.add(const Duration(minutes: 10)),
    );
    await pumpReview(tester, rig: rig);
    rig.playback.latest.advanceTo(const Duration(seconds: 12));
    await tester.pump();
    expect(find.text('0:12'), findsOneWidget);

    // 새 재생기는 열린 뒤에도 보던 위치로 가는 동안 위치가 0이다.
    rig.playback.seekGate = Completer<void>();
    rig.repo.versions['draft-2'] = draftVersion(
      urlsExpireAt: rig.clock.current.add(const Duration(minutes: 70)),
      pieces: [videoPiece(url: 'https://files.test/v2-fresh.mp4')],
    );
    await tester.pump(const Duration(minutes: 5, seconds: 1));
    await tester.pump();
    await tester.pump();
    expect(rig.playback.urls.last, 'https://files.test/v2-fresh.mp4');
    expect(rig.playback.latest.position, Duration.zero);

    // 잠깐이라도 0:00으로 돌아가 보이면 안 된다.
    expect(find.text('0:00'), findsNothing);
    expect(find.text('0:12'), findsOneWidget);

    rig.playback.seekGate!.complete();
    await tester.pumpAndSettle();
    expect(find.text('0:12'), findsOneWidget);
    expect(rig.playback.latest.position, const Duration(seconds: 12));
  });

  testWidgets(
    'refreshes the urls once when playback fails and then shows the video error',
    (tester) async {
      final rig = await pumpReview(tester);
      expect(rig.repo.versionFetchCount, 1);

      rig.playback.latest.fail('HTTP 403');
      await tester.pumpAndSettle();
      expect(rig.repo.versionFetchCount, 2, reason: 'one refresh');
      expect(find.text('영상을 불러오지 못했어요'), findsNothing);

      rig.playback.latest.fail('HTTP 403');
      await tester.pumpAndSettle();
      expect(rig.repo.versionFetchCount, 2, reason: 'no loop');
      expect(find.text('영상을 불러오지 못했어요'), findsOneWidget);
      expect(find.text('연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);

      await tester.tap(find.text('다시 시도'));
      await tester.pumpAndSettle();
      expect(rig.repo.versionFetchCount, 3);
      expect(find.text('영상을 불러오지 못했어요'), findsNothing);
    },
  );

  testWidgets('shows the shared loading and video error states', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.versionGate = Completer<void>();
    await pumpReview(tester, rig: rig, settle: false);
    await tester.pump();
    expect(find.text('불러오는 중'), findsOneWidget);
    rig.repo.versionGate!.complete();
    await tester.pumpAndSettle();
    expect(find.text('불러오는 중'), findsNothing);

    final failing = ReviewRig();
    failing.repo.failVersion = true;
    await pumpReview(tester, rig: failing);
    expect(find.text('영상을 불러오지 못했어요'), findsOneWidget);
    expect(find.text('연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    failing.repo.failVersion = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('영상 v2 · 파일 #A12 검토'), findsOneWidget);
  });

  testWidgets('card news and blog failures only change the title', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(format: DraftFormat.cardNews);
    rig.repo.failVersion = true;
    await pumpReview(tester, rig: rig);
    expect(find.text('초안을 불러오지 못했어요'), findsOneWidget);
    expect(find.text('연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);
  });

  testWidgets('shows the purged message instead of the player', (tester) async {
    final rig = ReviewRig();
    rig.repo.versions['draft-2'] = draftVersion(
      filesPurged: true,
      pieces: [videoPiece(url: null)],
    );
    await pumpReview(tester, rig: rig);

    expect(find.text('보관 기간이 지나 초안 파일을 지웠어요. 댓글은 남아 있어요.'), findsOneWidget);
    expect(rig.playback.made, isEmpty);
    expect(find.text('도입부 손 클로즈업이 좋아요. 그대로 가주세요.'), findsWidgets);
  });

  testWidgets('shows the empty state for the creator with an upload button', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = emptyOverview();
    await pumpReview(tester, rig: rig);

    expect(find.text('기획 방향대로 만든 초안을 올려 주세요.'), findsOneWidget);
    expect(find.text('초안 올리기'), findsWidgets);
    await tester.tap(find.text('초안 올리기').last);
    await tester.pumpAndSettle();
    expect(find.text('upload-page'), findsOneWidget);
  });

  testWidgets('shows the empty state for the brand without an upload button', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = emptyOverview().copyWith(canUpload: false);
    await pumpReview(tester, rig: rig, role: CollaborationRole.commissioner);

    expect(find.text('크리에이터가 초안을 준비하고 있어요.'), findsOneWidget);
    expect(find.text('초안 올리기'), findsNothing);
  });

  testWidgets(
    'opens the version of the id alone and reads the status of its collaboration',
    (tester) async {
      final rig = await pumpReview(tester, path: '/drafts/draft-2');

      expect(rig.repo.fetchedOverviewIds, [draftCollabId]);
      expect(find.text('영상 v2 · 파일 #A12 검토'), findsOneWidget);
      expect(find.bySemanticsLabel('판본 고르기'), findsOneWidget);
    },
  );

  testWidgets('shows the uploaded notice after arriving from the upload page', (
    tester,
  ) async {
    await pumpReview(tester, extra: const DraftArrival(2));
    expect(find.text('초안 v2를 올렸어요. 브랜드에게 알렸어요.'), findsOneWidget);
  });

  testWidgets('the back button returns to the splash when nothing is below', (
    tester,
  ) async {
    await pumpReview(tester);
    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();
    // 협업 진행 화면(07)은 광고주 통합으로 지웠다.
    expect(find.text('splash-page'), findsOneWidget);
  });

  testWidgets('does not overflow at 1.3x text scale in light and dark', (
    tester,
  ) async {
    await pumpReview(tester, largeText: true);
    expect(tester.takeException(), isNull);
    await pumpReview(tester, largeText: true, theme: coraDarkTheme);
    expect(tester.takeException(), isNull);
  });

  group('review fixes', () {
    // 판본 셋(v3이 최신)에서 지난 판본끼리 옮긴다: 띠가 그대로라 화면 조각이 다시 만들어지지 않는 경우다.
    DraftOverview threeVersions(DraftFormat format) => draftOverview(
      format: format,
      versions: [
        for (final n in [1, 2, 3])
          DraftVersionSummary(
            id: 'draft-$n',
            version: n,
            submittedAt: DateTime.utc(2026, 11, 20 + n),
            approvedAt: null,
            fileCodes: ['A0$n'],
          ),
      ],
    );

    ReviewRig cardRig() {
      final rig = ReviewRig();
      rig.repo.overview = threeVersions(DraftFormat.cardNews);
      for (final n in [1, 2, 3]) {
        rig.repo.versions['draft-$n'] = draftVersion(
          id: 'draft-$n',
          version: n,
          isLatest: n == 3,
          pieces: [imagesPiece(count: 4, code: 'B0$n')],
          comments: const [],
        );
      }
      return rig;
    }

    testWidgets(
      'switching versions puts the card news pager back on the first card',
      (tester) async {
        final rig = await pumpReview(
          tester,
          rig: cardRig(),
          path: '/collaborations/$draftCollabId/drafts/draft-2',
        );
        await tester.fling(find.byType(PageView), const Offset(-300, 0), 1000);
        await tester.pumpAndSettle();
        await tester.fling(find.byType(PageView), const Offset(-300, 0), 1000);
        await tester.pumpAndSettle();
        expect(find.text('3 / 4'), findsOneWidget);

        await tester.tap(find.bySemanticsLabel('판본 고르기'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('v1'));
        await tester.pumpAndSettle();

        // 상태와 화면이 같은 장을 가리킨다(다른 장에 댓글이 달리지 않는다).
        expect(find.text('1 / 4'), findsOneWidget);
        expect(rig.repo.fetchedVersionIds.last, 'draft-1');
        final pager = tester.widget<PageView>(find.byType(PageView));
        expect(pager.controller!.page, 0);
      },
    );

    testWidgets(
      'switching video versions starts the new one at zero and paused',
      (tester) async {
        final rig = ReviewRig();
        rig.repo.overview = threeVersions(DraftFormat.video);
        for (final n in [1, 2, 3]) {
          rig.repo.versions['draft-$n'] = draftVersion(
            id: 'draft-$n',
            version: n,
            isLatest: n == 3,
            pieces: [
              videoPiece(code: 'A0$n', url: 'https://files.test/v$n.mp4'),
            ],
          );
        }
        await pumpReview(
          tester,
          rig: rig,
          path: '/collaborations/$draftCollabId/drafts/draft-2',
        );
        rig.playback.latest.advanceTo(const Duration(seconds: 12));
        await rig.playback.latest.play();

        await tester.tap(find.bySemanticsLabel('판본 고르기'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('v1'));
        await tester.pumpAndSettle();

        final fresh = rig.playback.latest;
        expect(fresh.url, 'https://files.test/v1.mp4');
        expect(fresh.position, Duration.zero);
        expect(fresh.playing, isFalse);
        expect(fresh.seeks, isEmpty);
      },
    );

    testWidgets(
      'offers the link submission from the version alone once approved',
      (tester) async {
        final rig = ReviewRig();
        rig.repo.versions['draft-2'] = draftVersion(
          creatorAd: true,
          brandAd: true,
          approvedAt: DateTime.utc(2026, 11, 23, 6),
          approvedCodes: ['A12'],
          canComment: false,
          canConfirmAd: false,
        );
        await pumpReview(tester, rig: rig, path: '/drafts/draft-2');

        expect(find.text('판본 v2 · 파일 #A12의 게시가 승인됐어요.'), findsOneWidget);
        expect(find.text('게시하고 링크를 제출해 주세요.'), findsOneWidget);
        await tester.tap(find.text('게시 링크 제출하기'));
        await tester.pumpAndSettle();
        expect(find.text('submit-page'), findsOneWidget);
      },
    );

    testWidgets(
      'names the version rows and lets a screen reader move the scrubber',
      (tester) async {
        final handle = tester.ensureSemantics();
        final rig = await pumpReview(tester);

        expect(
          tester.getSemantics(find.bySemanticsLabel('재생 위치')),
          isSemantics(hasIncreaseAction: true, hasDecreaseAction: true),
        );
        tester.semantics.increase(find.semantics.byLabel('재생 위치'));
        await tester.pumpAndSettle();
        expect(rig.playback.latest.position, const Duration(seconds: 5));
        tester.semantics.decrease(find.semantics.byLabel('재생 위치'));
        await tester.pumpAndSettle();
        expect(rig.playback.latest.position, Duration.zero);

        await tester.tap(find.bySemanticsLabel('판본 고르기'));
        await tester.pumpAndSettle();
        expect(
          tester.getSemantics(find.bySemanticsLabel('v1')),
          isSemantics(isButton: true, hasTapAction: true),
        );
        handle.dispose();
      },
    );

    testWidgets('the video area says 재생 when paused and 일시정지 while playing', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      final rig = await pumpReview(tester);
      expect(find.bySemanticsLabel('재생'), findsOneWidget);

      await rig.playback.latest.play();
      await tester.pump();
      expect(find.bySemanticsLabel('재생'), findsNothing);
      expect(find.bySemanticsLabel('일시정지'), findsOneWidget);

      await tester.tap(find.bySemanticsLabel('일시정지'));
      await tester.pumpAndSettle();
      expect(rig.playback.latest.playing, isFalse);
      handle.dispose();
    });
  });

  testWidgets(
    'reloads to the new version when arriving from an upload while the page was already open',
    (tester) async {
      // 13fix 실제 확인: 검토에서 `새 버전 올리기`로 올리고 돌아오면(go) 검토 화면이 그대로 남아 이전 판본이 보이고
      // 도착 안내가 없었다.
      final rig = await pumpReview(tester);
      expect(find.text('영상 v2 · 파일 #A12 검토'), findsOneWidget);

      rig.repo.versions['draft-3'] = draftVersion(
        id: 'draft-3',
        version: 3,
        pieces: [videoPiece(code: 'A30')],
      );
      rig.repo.overview = draftOverview(
        versions: [
          for (final v in [1, 2, 3])
            DraftVersionSummary(
              id: 'draft-$v',
              version: v,
              submittedAt: DateTime.utc(2026, 11, 20 + v, 4),
              approvedAt: null,
              fileCodes: const ['A12'],
            ),
        ],
      );
      GoRouter.of(tester.element(find.byType(Scaffold).first)).go(
        '/collaborations/$draftCollabId/drafts',
        extra: const DraftArrival(3),
      );
      await tester.pumpAndSettle();

      expect(find.text('영상 v3 · 파일 #A30 검토'), findsOneWidget);
      expect(find.textContaining('초안 v3을 올렸어요'), findsOneWidget);
    },
  );
}

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/reels/domain/reel_item.dart';
import 'package:cora/features/reels/domain/reel_player.dart';
import 'package:cora/features/reels/presentation/reels_text.dart';
import 'package:cora/features/reels/presentation/widgets/reel_overlay.dart';
import 'package:cora/features/reels/presentation/widgets/reels_pager.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_reel_player.dart';
import 'reel_fixtures.dart';

class _Taps {
  int creator = 0;
  int propose = 0;
  int more = 0;
}

Future<void> _pump(
  WidgetTester tester,
  ReelItem item,
  _Taps taps, {
  bool openCreator = true,
  ThemeData? theme,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        reelPlayerFactoryProvider.overrideWithValue(FakeReelPlayerFactory()),
      ],
      child: MaterialApp(
        theme: theme ?? coraLightTheme,
        home: Scaffold(
          body: ReelsPager(
            items: [item],
            onViewed: (_) {},
            overlayBuilder: (context, item) => ReelOverlay(
              item: item,
              onPropose: () => taps.propose++,
              onMore: () => taps.more++,
              onOpenCreator: openCreator ? () => taps.creator++ : null,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pump();
}

void main() {
  setUpAll(loadAppFonts);
  late SemanticsHandle semantics;
  setUp(() => semantics = SemanticsBinding.instance.ensureSemantics());
  tearDown(() => semantics.dispose());

  test(
    'describes the kind line for a video, a photo and a missing follower count',
    () {
      expect(
        ReelsTexts.infoLine(videoReel(1, durationSec: 30, followers: 2100)),
        '릴스 0:30, 팔로워 2,100명',
      );
      expect(
        ReelsTexts.infoLine(videoReel(1, durationSec: 60, followers: null)),
        '릴스 1:00',
      );
      expect(ReelsTexts.infoLine(photoReel(1, followers: 640)), '사진, 팔로워 640명');
      expect(ReelsTexts.infoLine(photoReel(1, followers: null)), '사진');
    },
  );

  for (final (label, theme) in [
    ('light', coraLightTheme),
    ('dark', coraDarkTheme),
  ]) {
    testWidgets('shows name, caption, kind line and the buttons ($label)', (
      tester,
    ) async {
      useCanvasPhone(tester);
      await _pump(
        tester,
        videoReel(1, caption: '성수동 카페 릴스'),
        _Taps(),
        theme: theme,
      );

      expect(find.text('크리에이터 1'), findsOneWidget);
      expect(find.text('성수동 카페 릴스'), findsOneWidget);
      expect(find.text('릴스 0:30, 팔로워 2,100명'), findsOneWidget);
      expect(find.text('제안하기'), findsOneWidget);
      expect(find.bySemanticsLabel('소리 켜기'), findsOneWidget);
      expect(find.bySemanticsLabel('더보기'), findsOneWidget);
    });
  }

  testWidgets('routes name, propose and more taps to their callbacks', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final taps = _Taps();
    await _pump(tester, videoReel(1), taps);

    await tester.tap(find.text('크리에이터 1'));
    await tester.tap(find.text('제안하기'));
    await tester.tap(find.bySemanticsLabel('더보기'));

    expect((taps.creator, taps.propose, taps.more), (1, 1, 1));
  });

  testWidgets('toggles the sound label and has none for a photo', (
    tester,
  ) async {
    useCanvasPhone(tester);
    await _pump(tester, videoReel(1), _Taps());
    await tester.tap(find.bySemanticsLabel('소리 켜기'));
    await tester.pump();
    expect(find.bySemanticsLabel('소리 끄기'), findsOneWidget);

    await _pump(tester, photoReel(1), _Taps());
    expect(find.bySemanticsLabel('소리 켜기'), findsNothing);
    expect(find.bySemanticsLabel('소리 끄기'), findsNothing);
    expect(find.text('사진, 팔로워 2,100명'), findsOneWidget);
  });

  testWidgets('the name is not a button when the profile is already open', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final taps = _Taps();
    await _pump(tester, videoReel(1), taps, openCreator: false);

    await tester.tap(find.text('크리에이터 1'));

    expect(taps.creator, 0);
    expect(find.bySemanticsLabel('크리에이터 1 프로필 보기'), findsNothing);
  });

  testWidgets('does not overflow at 1.3x text scale on a small phone', (
    tester,
  ) async {
    useSmallPhoneWithLargeText(tester);
    await _pump(
      tester,
      videoReel(1, caption: '성수동 새로 생긴 카페의 아침 풍경을 담은 한 줄 설명이에요 아주 길게 이어져요'),
      _Taps(),
    );

    expect(tester.takeException(), isNull);
    expect(find.text('제안하기'), findsOneWidget);
  });
}

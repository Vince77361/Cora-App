import 'dart:async';

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/reels/domain/reel_item.dart';
import 'package:cora/features/reels/domain/reel_player.dart';
import 'package:cora/features/reels/presentation/widgets/reels_pager.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_reel_player.dart';
import 'reel_fixtures.dart';

class _Probe {
  final viewed = <String>[];
  int nearEnd = 0;
}

Widget _app(
  FakeReelPlayerFactory factory,
  _Probe probe,
  List<ReelItem> items, {
  int initialIndex = 0,
  bool withNearEnd = true,
}) {
  final pager = ReelsPager(
    items: items,
    initialIndex: initialIndex,
    onViewed: (item) => probe.viewed.add(item.postId),
    onNearEnd: withNearEnd ? () => probe.nearEnd++ : null,
    overlayBuilder: (context, item) => Align(
      alignment: Alignment.topLeft,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('overlay ${item.postId}'),
          if (item.isVideo)
            TextButton(
              onPressed: ReelsPagerScope.of(context).toggleMute,
              child: Text(
                ReelsPagerScope.of(context).muted ? 'sound off' : 'sound on',
              ),
            ),
        ],
      ),
    ),
  );
  return ProviderScope(
    overrides: [reelPlayerFactoryProvider.overrideWithValue(factory)],
    child: MaterialApp(
      theme: coraLightTheme,
      home: Scaffold(body: pager),
    ),
  );
}

Future<void> _swipeUp(WidgetTester tester) async {
  await tester.drag(find.byType(PageView), const Offset(0, -500));
  await tester.pumpAndSettle();
}

List<ReelItem> _videos(int n) => [for (var i = 1; i <= n; i++) videoReel(i)];

void main() {
  setUpAll(loadAppFonts);

  testWidgets('plays only the current reel muted and prepares the next two', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(_app(factory, _Probe(), _videos(10)));
    await tester.pump();

    expect(factory.created, hasLength(3));
    expect(factory.created.map((p) => p.initializeCalls), [1, 1, 1]);
    expect(factory.created.where((p) => p.playCalls > 0), hasLength(1));
    expect(factory.of('https://x/v1.mp4').playing, isTrue);
    expect(factory.created.every((p) => p.muted == true), isTrue);
  });

  testWidgets('pauses the passed reel and plays the next one on swipe', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(_app(factory, _Probe(), _videos(10)));
    await tester.pump();

    await _swipeUp(tester);

    expect(factory.of('https://x/v1.mp4').playing, isFalse);
    expect(factory.of('https://x/v2.mp4').playing, isTrue);
    expect(factory.of('https://x/v3.mp4').playing, isFalse);
    expect(find.text('overlay p2'), findsOneWidget);
  });

  testWidgets('never keeps more than four players and disposes passed ones', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(_app(factory, _Probe(), _videos(12)));
    await tester.pump();

    for (var i = 0; i < 10; i++) {
      await _swipeUp(tester);
      expect(factory.alive, lessThanOrEqualTo(4));
    }

    expect(factory.maxAlive, lessThanOrEqualTo(4));
    // 열한 번째 칸 기준으로 앞 한 칸·지금·뒤 두 칸만 산다.
    final alive = factory.created.where((p) => !p.disposed).map((p) => p.url);
    expect(alive, [
      'https://x/v10.mp4',
      'https://x/v11.mp4',
      'https://x/v12.mp4',
    ]);
    expect(factory.of('https://x/v1.mp4').disposed, isTrue);
    expect(factory.of('https://x/v5.mp4').disposed, isTrue);
  });

  testWidgets('disposes every player when the pager leaves the screen', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(_app(factory, _Probe(), _videos(5)));
    await tester.pump();

    await tester.pumpWidget(const SizedBox.shrink());

    expect(factory.alive, 0);
  });

  testWidgets('records a view after one second on a reel, once', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final probe = _Probe();
    await tester.pumpWidget(_app(FakeReelPlayerFactory(), probe, _videos(5)));
    await tester.pump();

    await tester.pump(const Duration(milliseconds: 900));
    expect(probe.viewed, isEmpty);
    await tester.pump(const Duration(milliseconds: 200));
    expect(probe.viewed, ['p1']);

    // 오래 머물러도 같은 칸은 한 번만.
    await tester.pump(const Duration(seconds: 5));
    expect(probe.viewed, ['p1']);

    // 다음 칸에서 되돌아와도 이미 본 칸은 다시 세지 않는다.
    await _swipeUp(tester);
    await tester.pump(const Duration(seconds: 2));
    expect(probe.viewed, ['p1', 'p2']);
    await tester.drag(find.byType(PageView), const Offset(0, 500));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 2));
    expect(probe.viewed, ['p1', 'p2']);
  });

  testWidgets('does not record a reel that is swiped past within a second', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final probe = _Probe();
    await tester.pumpWidget(_app(FakeReelPlayerFactory(), probe, _videos(5)));
    await tester.pump();

    await tester.pump(const Duration(milliseconds: 400));
    await _swipeUp(tester);
    await tester.pump(const Duration(milliseconds: 400));
    await _swipeUp(tester);
    await tester.pump(const Duration(seconds: 2));

    expect(probe.viewed, ['p3']);
  });

  testWidgets('asks for more when three reels are left, not before', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final probe = _Probe();
    await tester.pumpWidget(_app(FakeReelPlayerFactory(), probe, _videos(8)));
    await tester.pump();
    expect(probe.nearEnd, 0);

    // 8칸에서 지금 4번째면 남은 칸이 4개, 5번째면 3개.
    for (var i = 0; i < 3; i++) {
      await _swipeUp(tester);
    }
    expect(probe.nearEnd, 0);
    await _swipeUp(tester);
    expect(probe.nearEnd, 1);
  });

  testWidgets('keeps one mute switch for the whole feed', (tester) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(_app(factory, _Probe(), _videos(6)));
    await tester.pump();
    expect(find.text('sound off'), findsOneWidget);

    await tester.tap(find.text('sound off'));
    await tester.pump();
    expect(find.text('sound on'), findsOneWidget);
    expect(factory.created.every((p) => p.muted == false), isTrue);

    // 넘긴 뒤 새로 준비되는 칸도 소리를 켠 채다.
    await _swipeUp(tester);
    await _swipeUp(tester);
    expect(factory.of('https://x/v4.mp4').muted, isFalse);
    expect(find.text('sound on'), findsOneWidget);

    await tester.tap(find.text('sound on'));
    await tester.pump();
    expect(
      factory.created.where((p) => !p.disposed).every((p) => p.muted == true),
      isTrue,
    );
  });

  testWidgets('tapping the reel pauses and resumes it', (tester) async {
    useCanvasPhone(tester);
    final semantics = tester.ensureSemantics();
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(_app(factory, _Probe(), _videos(3)));
    await tester.pump();
    final player = factory.of('https://x/v1.mp4');

    await tester.tapAt(const Offset(195, 500));
    await tester.pump();
    expect(player.playing, isFalse);
    expect(find.bySemanticsLabel('재생'), findsOneWidget);

    await tester.tapAt(const Offset(195, 500));
    await tester.pump();
    expect(player.playing, isTrue);
    semantics.dispose();
  });

  testWidgets('a photo is one still picture with no player', (tester) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(
      _app(factory, _Probe(), [photoReel(1), videoReel(2)]),
    );
    await tester.pump();

    expect(factory.created, hasLength(1));
    expect(factory.created.single.url, 'https://x/v2.mp4');
    expect(find.text('overlay p1'), findsOneWidget);
    // 사진 칸에는 소리 단추가 없다.
    expect(find.text('sound off'), findsNothing);
  });

  testWidgets('shows only the poster until a reel is ready', (tester) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    final gate = Completer<void>();
    factory.gates['https://x/v1.mp4'] = gate;
    await tester.pumpWidget(_app(factory, _Probe(), _videos(2)));
    await tester.pump();

    expect(find.byKey(const ValueKey('video:https://x/v1.mp4')), findsNothing);
    expect(factory.of('https://x/v1.mp4').playCalls, 0);

    gate.complete();
    await tester.pump();
    await tester.pump();

    expect(
      find.byKey(const ValueKey('video:https://x/v1.mp4')),
      findsOneWidget,
    );
    expect(factory.of('https://x/v1.mp4').playing, isTrue);
  });

  testWidgets('drops a player removed from the list and plays its successor', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    final items = _videos(5);
    await tester.pumpWidget(_app(factory, _Probe(), items));
    await tester.pump();
    final first = factory.of('https://x/v1.mp4');

    // 신고한 칸을 목록에서 뺀 것과 같다.
    await tester.pumpWidget(_app(factory, _Probe(), items.sublist(1)));
    await tester.pump();

    expect(first.disposed, isTrue);
    expect(factory.of('https://x/v2.mp4').playing, isTrue);
    expect(find.text('overlay p2'), findsOneWidget);
  });

  testWidgets('starts at the given index', (tester) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    await tester.pumpWidget(
      _app(factory, _Probe(), _videos(6), initialIndex: 3),
    );
    await tester.pump();

    expect(find.text('overlay p4'), findsOneWidget);
    expect(factory.of('https://x/v4.mp4').playing, isTrue);
    // 바로 앞 한 칸과 뒤 두 칸.
    expect(factory.created.map((p) => p.url).toSet(), {
      'https://x/v3.mp4',
      'https://x/v4.mp4',
      'https://x/v5.mp4',
      'https://x/v6.mp4',
    });
  });

  testWidgets('goes back to the same reel when dragged less than 20 percent', (
    tester,
  ) async {
    useCanvasPhone(tester);
    await tester.pumpWidget(
      _app(FakeReelPlayerFactory(), _Probe(), _videos(4)),
    );
    await tester.pump();

    await tester.drag(find.byType(PageView), const Offset(0, -120));
    await tester.pumpAndSettle();

    expect(find.text('overlay p1'), findsOneWidget);
    expect(find.text('overlay p2'), findsNothing);
  });

  testWidgets('goes to the next reel when dragged 20 percent of the height', (
    tester,
  ) async {
    useCanvasPhone(tester);
    await tester.pumpWidget(
      _app(FakeReelPlayerFactory(), _Probe(), _videos(4)),
    );
    await tester.pump();

    // 화면 높이 844의 20%는 168.8. 시험의 끌기는 터치 기울기만큼을 먼저 쓰므로 넉넉히 끈다.
    await tester.drag(find.byType(PageView), const Offset(0, -200));
    await tester.pumpAndSettle();

    expect(find.text('overlay p2'), findsOneWidget);
  });

  testWidgets('a quick flick moves exactly one reel, and back moves one up', (
    tester,
  ) async {
    useCanvasPhone(tester);
    await tester.pumpWidget(
      _app(FakeReelPlayerFactory(), _Probe(), _videos(6)),
    );
    await tester.pump();

    await tester.fling(find.byType(PageView), const Offset(0, -80), 3000);
    await tester.pumpAndSettle();
    expect(find.text('overlay p2'), findsOneWidget);

    await tester.fling(find.byType(PageView), const Offset(0, 80), 3000);
    await tester.pumpAndSettle();
    expect(find.text('overlay p1'), findsOneWidget);
  });

  testWidgets('settles into the next reel within the proposed duration', (
    tester,
  ) async {
    useCanvasPhone(tester);
    await tester.pumpWidget(
      _app(FakeReelPlayerFactory(), _Probe(), _videos(4)),
    );
    await tester.pump();

    final gesture = await tester.startGesture(const Offset(195, 600));
    // 터치 기울기를 넘긴 뒤 끈다(한 번에 크게 움직이면 끌기가 시작되지 않는다).
    await gesture.moveBy(const Offset(0, -40));
    await gesture.moveBy(const Offset(0, -300));
    await tester.pump();
    await gesture.up();
    // 놓은 뒤 280ms 안에 다음 칸에 닿는다.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 290));
    final page = tester.state<ScrollableState>(find.byType(Scrollable));
    expect(page.position.pixels, closeTo(844, 0.5));
  });

  testWidgets('pauses while another page covers it and resumes after', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final factory = FakeReelPlayerFactory();
    final navigator = GlobalKey<NavigatorState>();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [reelPlayerFactoryProvider.overrideWithValue(factory)],
        child: MaterialApp(
          navigatorKey: navigator,
          theme: coraLightTheme,
          home: Scaffold(
            body: ReelsPager(
              items: _videos(3),
              onViewed: (_) {},
              overlayBuilder: (context, item) => const SizedBox.shrink(),
            ),
          ),
        ),
      ),
    );
    await tester.pump();
    final player = factory.of('https://x/v1.mp4');
    expect(player.playing, isTrue);

    navigator.currentState!.push(
      MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('B5'))),
    );
    await tester.pumpAndSettle();
    expect(player.playing, isFalse);

    navigator.currentState!.pop();
    await tester.pumpAndSettle();
    expect(player.playing, isTrue);
  });

  testWidgets('does not ask again when the same list comes back unchanged', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final probe = _Probe();
    final factory = FakeReelPlayerFactory();
    final items = _videos(2);
    await tester.pumpWidget(_app(factory, probe, items));
    await tester.pump();
    expect(probe.nearEnd, 1);

    // 같은 칸을 새 목록에 담아 다시 넣어도(새로 받은 것이 없을 때) 또 묻지 않는다.
    await tester.pumpWidget(_app(factory, probe, [...items]));
    await tester.pump();
    expect(probe.nearEnd, 1);

    // 목록이 길어지면(남은 칸이 아직 적으면) 다시 묻는다.
    await tester.pumpWidget(_app(factory, probe, _videos(3)));
    await tester.pump();
    expect(probe.nearEnd, 2);
  });

  testWidgets(
    'keeps separate players and view records for a post that appears twice',
    (tester) async {
      useCanvasPhone(tester);
      final factory = FakeReelPlayerFactory();
      final viewed = <String>[];
      final items = [
        videoReel(1).withEntryKey('0:p1'),
        videoReel(2).withEntryKey('0:p2'),
        videoReel(1).withEntryKey('1:p1'),
      ];
      await tester.pumpWidget(
        ProviderScope(
          overrides: [reelPlayerFactoryProvider.overrideWithValue(factory)],
          child: MaterialApp(
            theme: coraLightTheme,
            home: Scaffold(
              body: ReelsPager(
                items: items,
                onViewed: (item) => viewed.add(item.key),
                overlayBuilder: (context, item) => Text('overlay ${item.key}'),
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      // 같은 게시물(p1)의 두 등장이 재생기를 따로 갖는다.
      expect(factory.created, hasLength(3));
      expect(
        factory.created.where((p) => p.url == 'https://x/v1.mp4'),
        hasLength(2),
      );

      await tester.pump(const Duration(seconds: 2));
      await _swipeUp(tester);
      await tester.pump(const Duration(seconds: 2));
      await _swipeUp(tester);
      expect(find.text('overlay 1:p1'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));

      // 새 등장에서도 본 기록이 다시 간다.
      expect(viewed, ['0:p1', '0:p2', '1:p1']);
    },
  );

  testWidgets('does not record a view while another page covers the reel', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final probe = _Probe();
    final navigator = GlobalKey<NavigatorState>();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          reelPlayerFactoryProvider.overrideWithValue(FakeReelPlayerFactory()),
        ],
        child: MaterialApp(
          navigatorKey: navigator,
          theme: coraLightTheme,
          home: Scaffold(
            body: ReelsPager(
              items: _videos(3),
              onViewed: (item) => probe.viewed.add(item.postId),
              overlayBuilder: (context, item) => const SizedBox.shrink(),
            ),
          ),
        ),
      ),
    );
    await tester.pump();

    // 1초가 되기 전에 다른 화면이 덮으면 그 사이에는 세지 않는다(덮는 전환이 끝나야 덮인 것으로 보이므로 일찍 민다).
    await tester.pump(const Duration(milliseconds: 100));
    navigator.currentState!.push(
      MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('B5'))),
    );
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 3));
    expect(probe.viewed, isEmpty);

    // 다시 보이면 처음부터 1초를 센다(덮기 전의 시간은 이어 세지 않는다).
    navigator.currentState!.pop();
    await tester.pumpAndSettle();
    expect(probe.viewed, isEmpty);
    await tester.pump(const Duration(milliseconds: 800));
    expect(probe.viewed, ['p1']);
  });

  testWidgets('a rebuilt list does not restart the running view timer', (
    tester,
  ) async {
    useCanvasPhone(tester);
    final probe = _Probe();
    final factory = FakeReelPlayerFactory();
    final items = _videos(5);
    await tester.pumpWidget(_app(factory, probe, items));
    await tester.pump();

    await tester.pump(const Duration(milliseconds: 600));
    // 같은 칸을 지키는 채 목록이 새로 들어온다(이어 받은 쪽이 붙었을 때).
    await tester.pumpWidget(_app(factory, probe, [...items, videoReel(6)]));
    await tester.pump(const Duration(milliseconds: 500));

    expect(probe.viewed, ['p1']);
  });
}

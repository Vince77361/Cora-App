import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_toast.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// 단추를 누르면 [onTap]에 현재 화면의 context를 넘긴다.
Widget _app(void Function(BuildContext context) onTap) {
  return MaterialApp(
    theme: coraLightTheme,
    home: Scaffold(
      body: Builder(
        builder: (context) => Center(
          child: TextButton(
            onPressed: () => onTap(context),
            child: const Text('누르기'),
          ),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('shows the text in a pill that goes away after three seconds', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app((context) => showCoraToast(context, '저장하지 못했어요.')),
    );

    await tester.tap(find.text('누르기'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text('저장하지 못했어요.'), findsOneWidget);
    // 라이트 테마: 글자색 배경 위에 배경색 글씨.
    final context = tester.element(find.text('누르기'));
    final material = tester.widget<Material>(
      find
          .ancestor(
            of: find.text('저장하지 못했어요.'),
            matching: find.byType(Material),
          )
          .first,
    );
    expect(material.color, context.colors.text);
    expect(
      tester.widget<Text>(find.text('저장하지 못했어요.')).style?.color,
      context.colors.background,
    );
    // 아래에서 24 띄운 가로 16 여백의 알약.
    final rect = tester.getRect(find.byType(Material).last);
    expect(rect.left, 16);
    expect(
      tester.view.physicalSize.width / tester.view.devicePixelRatio -
          rect.right,
      16,
    );
    expect(
      tester.view.physicalSize.height / tester.view.devicePixelRatio -
          rect.bottom,
      24,
    );

    await tester.pump(const Duration(milliseconds: 2700));
    expect(find.text('저장하지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 100));
    // 3초가 지나면 바로 없어지지 않고 짧게 옅어지다가 빠진다.
    expect(find.text('저장하지 못했어요.'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('저장하지 못했어요.'), findsNothing);
  });

  testWidgets('does nothing when the context is already unmounted', (
    tester,
  ) async {
    late BuildContext captured;
    var show = true;
    await tester.pumpWidget(
      MaterialApp(
        theme: coraLightTheme,
        home: StatefulBuilder(
          builder: (context, setState) => Scaffold(
            body: Center(
              child: show
                  ? Builder(
                      builder: (inner) {
                        captured = inner;
                        return TextButton(
                          onPressed: () => setState(() => show = false),
                          child: const Text('지우기'),
                        );
                      },
                    )
                  : const SizedBox(),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('지우기'));
    await tester.pump();
    expect(captured.mounted, isFalse);

    // 던지지 않고, 아무것도 띄우지 않는다.
    showCoraToast(captured, '늦게 온 실패');
    await tester.pump();
    expect(find.text('늦게 온 실패'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('lifts the toast by bottomOffset on top of the default', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app((context) => showCoraToast(context, '올려 띄움', bottomOffset: 72)),
    );

    await tester.tap(find.text('누르기'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    final rect = tester.getRect(
      find
          .ancestor(of: find.text('올려 띄움'), matching: find.byType(Material))
          .first,
    );
    // 기본 24에 72를 더한 96만큼 바닥에서 떠 있다.
    expect(
      tester.view.physicalSize.height / tester.view.devicePixelRatio -
          rect.bottom,
      96,
    );
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('a new toast replaces the previous one', (tester) async {
    var count = 0;
    await tester.pumpWidget(
      _app((context) => showCoraToast(context, '실패 ${++count}')),
    );

    await tester.tap(find.text('누르기'));
    await tester.pump();
    expect(find.text('실패 1'), findsOneWidget);

    // 앞의 것이 남아 있어도 새로 누르면 새 것 하나만 보인다. 같은 문구도 다시 뜬다.
    await tester.pump(const Duration(seconds: 1));
    await tester.tapAt(const Offset(400, 300));
    await tester.pump();
    expect(find.text('실패 1'), findsNothing);
    expect(find.text('실패 2'), findsOneWidget);

    // 새 토스트의 3초는 새로 센다.
    await tester.pump(const Duration(milliseconds: 2500));
    expect(find.text('실패 2'), findsOneWidget);
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('실패 2'), findsNothing);
  });

  testWidgets('is announced as a live region', (tester) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(
      _app((context) => showCoraToast(context, '저장하지 못했어요.')),
    );

    await tester.tap(find.text('누르기'));
    await tester.pump();

    expect(
      tester.getSemantics(find.text('저장하지 못했어요.')),
      matchesSemantics(
        label: '저장하지 못했어요.',
        isLiveRegion: true,
        hasEnabledState: false,
      ),
    );
    await tester.pump(const Duration(seconds: 4));
    semantics.dispose();
  });

  testWidgets('stays after the screen that showed it is popped', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: coraLightTheme,
        home: Builder(
          builder: (home) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(home).push(
                MaterialPageRoute<void>(
                  builder: (page) => Scaffold(
                    body: TextButton(
                      onPressed: () {
                        showCoraToast(page, '보냈어요.');
                        Navigator.of(page).pop();
                      },
                      child: const Text('보내고 닫기'),
                    ),
                  ),
                ),
              ),
              child: const Text('열기'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('열기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('보내고 닫기'));
    await tester.pumpAndSettle();

    expect(find.text('열기'), findsOneWidget);
    expect(find.text('보냈어요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('보냈어요.'), findsNothing);
  });

  testWidgets('is visible and tappable above an open modal bottom sheet', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: coraLightTheme,
        home: Builder(
          builder: (home) => Scaffold(
            body: TextButton(
              onPressed: () => showModalBottomSheet<void>(
                context: home,
                builder: (sheet) => SizedBox(
                  height: 300,
                  width: double.infinity,
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: TextButton(
                      onPressed: () => showCoraToast(sheet, '시트 안에서 실패했어요.'),
                      child: const Text('시트 단추'),
                    ),
                  ),
                ),
              ),
              child: const Text('시트 열기'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('시트 열기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('시트 단추'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    // 시트(모달 라우트)가 떠 있는데도 토스트가 그 위에서 눌린다(가려지지 않는다).
    final toast = find.text('시트 안에서 실패했어요.');
    expect(toast, findsOneWidget);
    expect(toast.hitTestable(), findsOneWidget);
    expect(find.text('시트 단추'), findsOneWidget);

    await tester.pump(const Duration(seconds: 4));
    expect(toast, findsNothing);
    // 시트는 그대로 열려 있다.
    expect(find.text('시트 단추'), findsOneWidget);
  });
}

import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/swipe_deck/swipe_deck.dart';
import 'package:cora/core/ui/swipe_deck/swipe_stamp.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _wrap(Widget child) => MaterialApp(
  theme: coraLightTheme,
  home: Scaffold(
    body: Center(child: SizedBox(width: 300, height: 400, child: child)),
  ),
);

SwipeDeck<String> _deck({
  Map<SwipeOutcome, String>? stampLabels,
  Future<void> Function(String, SwipeOutcome)? onSwiped,
}) => SwipeDeck<String>(
  items: const ['a', 'b'],
  stampLabels: stampLabels,
  cardBuilder: (context, item) => ColoredBox(
    color: Colors.grey,
    child: Center(child: Text('card $item')),
  ),
  onSwiped: onSwiped ?? (_, _) async {},
  empty: const Text('empty'),
);

void main() {
  testWidgets('shows custom stamp labels on the swipe deck', (tester) async {
    await tester.pumpWidget(
      _wrap(
        _deck(
          stampLabels: const {SwipeOutcome.like: '입찰', SwipeOutcome.pass: '넘김'},
        ),
      ),
    );
    // 맨 위와 뒤 카드가 도장을 하나씩 단다. 표에 없는 방향(저장)은 지금 글자 그대로다.
    expect(find.text('입찰'), findsNWidgets(2));
    expect(find.text('넘김'), findsNWidgets(2));
    expect(find.text('저장'), findsNWidgets(2));
    expect(find.text('하트'), findsNothing);

    // 끌면 그 방향의 도장이 보인다.
    final gesture = await tester.startGesture(
      tester.getCenter(find.text('card a')),
    );
    await gesture.moveBy(const Offset(60, 0));
    await tester.pump();
    final stamp = find.ancestor(
      of: find.text('입찰'),
      matching: find.byType(Opacity),
    );
    expect([
      for (final o in tester.widgetList<Opacity>(stamp)) o.opacity,
    ], contains(greaterThan(0)));
    await gesture.up();
    await tester.pumpAndSettle();
  });

  testWidgets('keeps the default stamp labels without a table', (tester) async {
    await tester.pumpWidget(_wrap(_deck()));
    expect(find.text('하트'), findsNWidgets(2));
    expect(find.text('넘김'), findsNWidgets(2));
    expect(find.text('저장'), findsNWidgets(2));

    await tester.pumpWidget(
      _wrap(
        const Center(
          child: SwipeStamp(
            SwipeOutcome.like,
            labels: {SwipeOutcome.like: '입찰'},
          ),
        ),
      ),
    );
    expect(find.text('입찰'), findsOneWidget);

    // 빈 글자면 그 방향의 도장을 그리지 않는다.
    await tester.pumpWidget(
      _wrap(
        const Center(
          child: SwipeStamp(SwipeOutcome.hold, labels: {SwipeOutcome.hold: ''}),
        ),
      ),
    );
    expect(find.byType(DecoratedBox), findsNothing);
    expect(find.text('저장'), findsNothing);
  });

  testWidgets('puts the card back quietly when onSwiped returns it', (
    tester,
  ) async {
    var calls = 0;
    await tester.pumpWidget(
      _wrap(
        _deck(
          onSwiped: (item, outcome) async {
            calls++;
            throw const SwipeCardReturned();
          },
        ),
      ),
    );
    await tester.drag(find.text('card a'), const Offset(200, 0));
    await tester.pumpAndSettle();

    // 오류로 알리지 않고(takeException이 비어 있다) 카드가 제자리에 있다.
    expect(tester.takeException(), isNull);
    expect(calls, 1);
    expect(find.text('card a'), findsOneWidget);
    expect(tester.getCenter(find.text('card a')).dx, closeTo(400, 1));

    // 돌아온 카드는 다시 넘길 수 있다.
    await tester.drag(find.text('card a'), const Offset(200, 0));
    await tester.pumpAndSettle();
    expect(calls, 2);
  });
}

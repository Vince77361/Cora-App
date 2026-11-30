import 'dart:async';

import 'package:cora/core/async/serial_task_queue.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('runs tasks one at a time in the order they were added', () async {
    final queue = SerialTaskQueue();
    final log = <String>[];
    final first = Completer<void>();
    final second = Completer<void>();

    final a = queue.run(() async {
      log.add('a start');
      await first.future;
      log.add('a end');
    });
    final b = queue.run(() async {
      log.add('b start');
      await second.future;
      log.add('b end');
    });
    await pumpEventQueue();
    expect(log, ['a start']);

    // 뒤의 일이 먼저 끝날 준비가 돼도 앞의 일이 끝나기 전에는 시작하지 않는다.
    second.complete();
    await pumpEventQueue();
    expect(log, ['a start']);

    first.complete();
    await Future.wait([a, b]);
    expect(log, ['a start', 'a end', 'b start', 'b end']);
  });

  test('keeps running later tasks after one fails', () async {
    final queue = SerialTaskQueue();
    final log = <String>[];

    final failed = queue.run<void>(() async {
      log.add('a');
      throw StateError('a failed');
    });
    final next = queue.run(() async => log.add('b'));

    await expectLater(failed, throwsStateError);
    await next;
    expect(log, ['a', 'b']);
  });

  test("returns each task's own result or error", () async {
    final queue = SerialTaskQueue();

    final one = queue.run(() async => 1);
    final boom = queue.run<int>(() async => throw const FormatException('x'));
    final three = queue.run(() async => 'three');

    expect(await one, 1);
    await expectLater(boom, throwsFormatException);
    expect(await three, 'three');
  });

  test('reports idle only when nothing is queued or running', () async {
    final queue = SerialTaskQueue();
    expect(queue.idle, isTrue);

    final gate = Completer<void>();
    final a = queue.run(() => gate.future);
    final b = queue.run(() async {});
    expect(queue.idle, isFalse);

    await pumpEventQueue();
    expect(queue.idle, isFalse);

    gate.complete();
    await Future.wait([a, b]);
    expect(queue.idle, isTrue);

    final failing = queue.run<void>(() async => throw StateError('x'));
    expect(queue.idle, isFalse);
    await expectLater(failing, throwsStateError);
    expect(queue.idle, isTrue);
  });

  test('reports an unexpected error of a task nobody waits for', () async {
    final reported = <FlutterErrorDetails>[];
    final previous = FlutterError.onError;
    FlutterError.onError = reported.add;
    addTearDown(() => FlutterError.onError = previous);
    final queue = SerialTaskQueue();
    var ran = false;

    queue.enqueue(() async => throw StateError('boom'));
    queue.enqueue(() async => ran = true);
    await pumpEventQueue();

    expect(reported.single.exception, isStateError);
    expect(ran, isTrue);
    expect(queue.idle, isTrue);
  });
}

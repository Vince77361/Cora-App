import 'dart:async';

import 'package:flutter/foundation.dart';

/// 넣은 순서대로 한 번에 하나씩 일을 실행하는 작은 순서 실행기.
///
/// 둘러보기 덱은 카드를 바로 넘기고 서버 저장을 뒤로 미룬다. 저장과 되돌리기가 사용자가 한 순서대로
/// 서버에 닿아야 서버의 판단(예: 서로 관심이 된 하트는 되돌릴 수 없다)이 그대로 살아서, 일을 겹쳐
/// 보내지 않고 앞의 일이 끝난 뒤에 다음 일을 시작한다.
class SerialTaskQueue {
  /// 마지막으로 넣은 일이 끝나는 때. 실패도 "끝남"으로 바꿔 두어 앞 일의 예외가 사슬을 끊지 않는다.
  Future<void> _tail = Future<void>.value();
  int _waiting = 0;

  /// 넣었지만 아직 끝나지 않은(기다리거나 도는) 일이 없다.
  bool get idle => _waiting == 0;

  /// [task]를 앞의 일이 모두 끝난 뒤에 실행한다. 돌려주는 Future는 그 일의 결과나 예외를 그대로 낸다.
  Future<T> run<T>(Future<T> Function() task) {
    _waiting++;
    final result = _tail.then((_) => task());
    _tail = result.then<void>(
      (_) => _waiting--,
      onError: (Object _) => _waiting--,
    );
    return result;
  }

  /// 기다리지 않을 일을 넣는다. [run]의 Future는 큐가 안에서 듣고 있어서 버리면 그 오류가 조용히 사라진다.
  /// 예상한 실패(저장 실패)는 일 안에서 받으므로, 여기까지 온 오류는 예상하지 못한 것이라 Flutter 오류로 알린다.
  void enqueue(Future<void> Function() task) {
    unawaited(
      run(task).catchError((Object error, StackTrace stack) {
        FlutterError.reportError(
          FlutterErrorDetails(
            exception: error,
            stack: stack,
            library: 'serial task queue',
            context: ErrorDescription('while running a queued task'),
          ),
        );
      }),
    );
  }
}

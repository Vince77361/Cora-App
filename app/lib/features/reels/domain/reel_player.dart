import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 릴스 영상 한 개를 재생하는 포트. 화면이 `video_player`를 직접 쓰지 않게 하고, 시험이 손으로 쓴
/// 가짜로 바꿔 끼운다. 반복 재생은 구현이 켠다.
abstract class ReelPlayer {
  /// 영상을 열고 첫 화면까지 준비한다. 실패해도 던지지 않고 [isReady]가 false로 남는다(그림만 보인다).
  Future<void> initialize();
  Future<void> play();
  Future<void> pause();
  Future<void> setMuted(bool muted);

  /// [initialize]가 끝나 그릴 수 있다.
  bool get isReady;

  /// 영상 화면. 부모가 정한 칸을 비율을 지켜 가득 채운다(넘치는 부분은 자른다). [isReady]일 때만 부른다.
  Widget buildView();

  /// 한 번만 부른다. 부른 뒤에는 어떤 메서드도 부르지 않는다.
  void dispose();
}

abstract class ReelPlayerFactory {
  ReelPlayer create(String url);
}

/// 기본값은 일부러 던진다. main.dart가 `video_player` 구현을 넣고, 시험이 가짜로 바꿔 끼운다.
final reelPlayerFactoryProvider = Provider<ReelPlayerFactory>(
  (ref) =>
      throw UnimplementedError('reelPlayerFactoryProvider must be overridden'),
);

import 'package:flutter/widgets.dart';
import 'package:video_player/video_player.dart';

import '../domain/reel_player.dart';

/// `video_player`로 영상을 스트리밍하는 [ReelPlayer]. 처음 소리는 꺼져 있고 끝나면 처음부터 다시 돈다.
class VideoPlayerReelPlayer implements ReelPlayer {
  VideoPlayerReelPlayer(String url)
    : _controller = VideoPlayerController.networkUrl(
        Uri.parse(url),
        // 소리를 켜지 않은 영상이 기기에서 듣던 음악을 끊지 않게 한다.
        videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
      );

  final VideoPlayerController _controller;
  bool _muted = true;
  bool _failed = false;
  bool _disposed = false;

  @override
  Future<void> initialize() async {
    try {
      await _controller.initialize();
      if (_disposed) return;
      await _controller.setLooping(true);
      await _controller.setVolume(_muted ? 0 : 1);
    } catch (_) {
      // 주소 만료·형식 오류는 칸이 그림만 보이면 된다. 사유는 남기지 않는다(주소에 토큰이 있을 수 있다).
      _failed = true;
    }
  }

  @override
  bool get isReady =>
      !_disposed &&
      !_failed &&
      _controller.value.isInitialized &&
      !_controller.value.hasError;

  @override
  Future<void> play() async {
    if (isReady) await _controller.play();
  }

  @override
  Future<void> pause() async {
    if (isReady) await _controller.pause();
  }

  @override
  Future<void> setMuted(bool muted) async {
    _muted = muted;
    if (isReady) await _controller.setVolume(muted ? 0 : 1);
  }

  @override
  Widget buildView() {
    final size = _controller.value.size;
    if (size.isEmpty) return const SizedBox.shrink();
    return SizedBox.expand(
      child: FittedBox(
        fit: BoxFit.cover,
        clipBehavior: Clip.hardEdge,
        child: SizedBox(
          width: size.width,
          height: size.height,
          child: VideoPlayer(_controller),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _disposed = true;
    _controller.dispose();
  }
}

class VideoPlayerReelPlayerFactory implements ReelPlayerFactory {
  const VideoPlayerReelPlayerFactory();

  @override
  ReelPlayer create(String url) => VideoPlayerReelPlayer(url);
}

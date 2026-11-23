import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:video_player/video_player.dart';

/// 영상 한 개를 재생하는 포트. 화면이 `video_player`를 직접 쓰지 않게 하고, 시험이 손으로 쓴 가짜로 바꿔 끼운다.
/// 위치·재생 상태가 바뀌면 알린다.
abstract class DraftPlayback extends ChangeNotifier {
  /// 길이와 첫 화면을 읽었고 재생할 수 있다.
  bool get ready;

  /// 재생 오류(주소 만료 403 등). 없으면 null.
  String? get error;
  Duration get position;
  Duration get duration;
  bool get playing;

  Future<void> initialize();
  Future<void> play();
  Future<void> pause();
  Future<void> seekTo(Duration position);

  /// 영상 화면. 부모가 정한 칸 안에 비율을 지켜 담긴다.
  Widget buildView();
}

typedef DraftPlaybackFactory = DraftPlayback Function(String url);

/// 기본은 실제 재생기다. 서명 주소를 그대로 스트리밍한다. 시험이 가짜로 바꿔 끼운다.
final draftPlaybackFactoryProvider = Provider<DraftPlaybackFactory>(
  (ref) =>
      (url) => VideoPlayerPlayback(url),
);

class VideoPlayerPlayback extends DraftPlayback {
  VideoPlayerPlayback(String url)
    : _controller = VideoPlayerController.networkUrl(Uri.parse(url)) {
    _controller.addListener(notifyListeners);
  }

  final VideoPlayerController _controller;
  String? _initError;

  @override
  Future<void> initialize() async {
    try {
      await _controller.initialize();
    } catch (error) {
      _initError = '$error';
    }
    notifyListeners();
  }

  @override
  bool get ready => _controller.value.isInitialized && error == null;

  @override
  String? get error =>
      _initError ??
      (_controller.value.hasError ? _controller.value.errorDescription : null);

  @override
  Duration get position => _controller.value.position;

  @override
  Duration get duration => _controller.value.duration;

  @override
  bool get playing => _controller.value.isPlaying;

  @override
  Future<void> play() => _controller.play();

  @override
  Future<void> pause() => _controller.pause();

  @override
  Future<void> seekTo(Duration position) => _controller.seekTo(position);

  @override
  Widget buildView() {
    final size = _controller.value.size;
    if (size.isEmpty) return const SizedBox.shrink();
    return FittedBox(
      fit: BoxFit.contain,
      child: SizedBox(
        width: size.width,
        height: size.height,
        child: VideoPlayer(_controller),
      ),
    );
  }

  @override
  void dispose() {
    _controller.removeListener(notifyListeners);
    _controller.dispose();
    super.dispose();
  }
}

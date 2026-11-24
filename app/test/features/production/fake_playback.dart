import 'dart:async';

import 'package:cora/features/production/presentation/widgets/draft_playback.dart';
import 'package:flutter/material.dart';

/// 손으로 쓴 가짜 재생기. 위치와 재생 상태를 테스트가 정하고, 어느 주소로 만들었는지 기록한다.
class FakePlayback extends DraftPlayback {
  FakePlayback(this.url, {this.duration = const Duration(seconds: 30)});

  final String url;
  @override
  final Duration duration;
  Duration _position = Duration.zero;
  bool _playing = false;
  bool _ready = false;
  String? _error;
  bool disposed = false;
  final seeks = <Duration>[];

  /// 있으면 이 약속이 끝날 때까지 `seekTo`가 위치를 옮기지 않는다(새 재생기가 자리 잡는 사이를 보려고).
  Completer<void>? seekGate;

  @override
  bool get ready => _ready;
  @override
  String? get error => _error;
  @override
  Duration get position => _position;
  @override
  bool get playing => _playing;

  @override
  Future<void> initialize() async {
    if (_error != null) return;
    _ready = true;
    notifyListeners();
  }

  @override
  Future<void> play() async {
    _playing = true;
    notifyListeners();
  }

  @override
  Future<void> pause() async {
    _playing = false;
    notifyListeners();
  }

  @override
  Future<void> seekTo(Duration to) async {
    seeks.add(to);
    await seekGate?.future;
    _position = to;
    notifyListeners();
  }

  /// 재생이 흘러 위치가 바뀐 것처럼 만든다.
  void advanceTo(Duration to) {
    _position = to;
    notifyListeners();
  }

  /// 재생 중 오류(예: 서명 주소 만료 403)를 일으킨다.
  void fail(String message) {
    _error = message;
    _ready = false;
    notifyListeners();
  }

  @override
  Widget buildView() => SizedBox.expand(key: ValueKey('video:$url'));

  @override
  void dispose() {
    disposed = true;
    super.dispose();
  }
}

class PlaybackLog {
  final made = <FakePlayback>[];

  /// 이 뒤에 만들어지는 재생기들의 `seekGate`.
  Completer<void>? seekGate;

  FakePlayback create(String url) {
    final p = FakePlayback(url)..seekGate = seekGate;
    made.add(p);
    return p;
  }

  FakePlayback get latest => made.last;
  List<String> get urls => [for (final p in made) p.url];
}

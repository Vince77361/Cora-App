import 'dart:async';

import 'package:cora/features/reels/domain/reel_player.dart';
import 'package:flutter/widgets.dart';

/// 손으로 쓴 가짜 재생기. 불린 횟수와 상태만 기록하고 그림은 이름 붙은 빈 상자다.
class FakeReelPlayer implements ReelPlayer {
  FakeReelPlayer(this.url, {this.initializeGate});

  final String url;

  /// 주면 이것이 끝날 때까지 [initialize]가 끝나지 않는다(준비 중인 칸 흉내).
  final Completer<void>? initializeGate;

  int initializeCalls = 0;
  int playCalls = 0;
  int pauseCalls = 0;
  bool playing = false;

  /// 마지막으로 받은 소리 설정. 아직 받은 적이 없으면 null이다.
  bool? muted;
  bool disposed = false;
  bool _ready = false;

  @override
  Future<void> initialize() async {
    initializeCalls++;
    final gate = initializeGate;
    if (gate != null) await gate.future;
    _ready = true;
  }

  @override
  bool get isReady => _ready && !disposed;

  @override
  Future<void> play() async {
    expect0(!disposed, 'play after dispose');
    playCalls++;
    playing = true;
  }

  @override
  Future<void> pause() async {
    expect0(!disposed, 'pause after dispose');
    pauseCalls++;
    playing = false;
  }

  @override
  Future<void> setMuted(bool value) async {
    expect0(!disposed, 'setMuted after dispose');
    muted = value;
  }

  @override
  Widget buildView() => SizedBox.expand(
    key: ValueKey('video:$url'),
    child: const ColoredBox(color: Color(0xFF223344)),
  );

  @override
  void dispose() {
    expect0(!disposed, 'double dispose');
    disposed = true;
    playing = false;
  }

  static void expect0(bool ok, String what) {
    if (!ok) throw StateError(what);
  }
}

class FakeReelPlayerFactory implements ReelPlayerFactory {
  /// 만들어진 순서대로의 재생기.
  final created = <FakeReelPlayer>[];

  /// 주소별로 준비를 늦출 문(없으면 바로 준비된다).
  final gates = <String, Completer<void>>{};

  /// 한꺼번에 살아 있었던 가장 큰 수.
  int maxAlive = 0;

  int get alive => created.where((p) => !p.disposed).length;

  FakeReelPlayer of(String url) => created.firstWhere((p) => p.url == url);

  @override
  ReelPlayer create(String url) {
    final player = FakeReelPlayer(url, initializeGate: gates[url]);
    created.add(player);
    if (alive > maxAlive) maxAlive = alive;
    return player;
  }
}

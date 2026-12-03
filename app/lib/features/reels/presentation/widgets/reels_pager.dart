import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_motion.dart';
import '../../../../core/theme/cora_swipe_tokens.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../domain/reel_item.dart';
import '../../domain/reel_player.dart';
import '../reels_text.dart';

/// 소리 켜기/끄기는 피드(또는 크게 보기) 전체에 하나다. 칸 위의 [ReelOverlay]가 이것을 읽고 누른다.
class ReelsPagerScope extends InheritedWidget {
  const ReelsPagerScope({
    super.key,
    required this.muted,
    required this.toggleMute,
    required super.child,
  });

  final bool muted;
  final VoidCallback toggleMute;

  static ReelsPagerScope of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<ReelsPagerScope>();
    assert(scope != null, 'ReelsPagerScope가 위에 없다');
    return scope!;
  }

  @override
  bool updateShouldNotify(ReelsPagerScope old) => muted != old.muted;
}

/// 릴스를 세로로 한 칸씩 넘겨 보는 위젯(B1, B5 크게 보기).
///
/// 영상 재생기는 지금 칸, 바로 앞 한 칸, 뒤 두 칸에만 둔다(최대 4개, 나머지는 해제). 재생은 지금 칸만 하고,
/// 뒤 두 칸은 `initialize`까지 해 두어 넘기자마자 뜬다. 칸의 재생기는 등장 키(`ReelItem.key`)로 기억해서, 목록에서 칸이
/// 빠지거나(신고) 뒤에 더해져도 같은 칸의 재생기를 그대로 쓴다. 소리는 처음에 꺼져 있고 전체에 하나다.
/// 칸을 누르면 멈추고 다시 누르면 재생한다. 한 칸에 [viewDwell] 이상 머물면 [onViewed]를 칸마다 한 번 부른다.
/// 남은 칸이 3개 이하가 되면 [onNearEnd]를 부른다(다음 쪽 받기).
///
/// 다른 화면이 위를 덮거나(`TickerMode` 꺼짐) 앱이 뒤로 가면 재생을 멈춘다.
class ReelsPager extends ConsumerStatefulWidget {
  const ReelsPager({
    super.key,
    required this.items,
    this.initialIndex = 0,
    required this.onViewed,
    this.onNearEnd,
    required this.overlayBuilder,
  });

  final List<ReelItem> items;
  final int initialIndex;
  final ValueChanged<ReelItem> onViewed;
  final VoidCallback? onNearEnd;

  /// 칸 위에 얹는 글과 단추. 빈 곳을 누르는 손은 칸의 멈춤/재생으로 간다.
  final Widget Function(BuildContext context, ReelItem item) overlayBuilder;

  /// 본 것으로 치는 머무는 시간.
  static const viewDwell = Duration(seconds: 1);

  /// 남은 칸이 이 수 이하면 더 받는다.
  static const nearEndRemaining = 3;

  /// 지금 칸 뒤로 미리 준비하는 칸 수와 앞으로 남겨 두는 칸 수.
  static const _ahead = 2;
  static const _behind = 1;

  @override
  ConsumerState<ReelsPager> createState() => _ReelsPagerState();
}

class _ReelsPagerState extends ConsumerState<ReelsPager>
    with WidgetsBindingObserver {
  late final PageController _page;
  late int _index;
  String? _currentId;
  int _dragStart = 0;

  final _players = <String, ReelPlayer>{};
  final _playing = <String>{};
  final _viewed = <String>{};
  Timer? _viewTimer;
  String? _viewTimerId;

  bool _muted = true;
  bool _userPaused = false;
  bool _appActive = true;
  bool _covered = false;

  List<ReelItem> get _items => widget.items;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _index = _items.isEmpty
        ? 0
        : widget.initialIndex.clamp(0, _items.length - 1);
    _dragStart = _index;
    _page = PageController(initialPage: _index);
    _activate();
    _checkNearEnd();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final covered = !TickerMode.valuesOf(context).enabled;
    if (covered != _covered) {
      _covered = covered;
      _applyPlayback();
      _syncViewTimer();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final active = state == AppLifecycleState.resumed;
    if (active == _appActive) return;
    _appActive = active;
    _applyPlayback();
    _syncViewTimer();
  }

  @override
  void didUpdateWidget(ReelsPager old) {
    super.didUpdateWidget(old);
    if (identical(old.items, widget.items)) return;
    if (_items.isEmpty) {
      _index = 0;
    } else if (_index >= _items.length) {
      _index = _items.length - 1;
      _after(() {
        if (_page.hasClients && _page.page?.round() != _index) {
          _page.jumpToPage(_index);
        }
      });
    }
    final id = _items.isEmpty ? null : _items[_index].key;
    if (id != _currentId) _userPaused = false;
    _activate();
    if (_items.length > old.items.length) _checkNearEnd();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _cancelViewTimer();
    for (final player in _players.values) {
      player.dispose();
    }
    _players.clear();
    _page.dispose();
    super.dispose();
  }

  void _after(VoidCallback fn) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) fn();
    });
  }

  /// 재생·해제 대상을 다시 고르고 지금 칸의 재생, 본 기록 타이머를 맞춘다.
  void _activate() {
    _currentId = _items.isEmpty ? null : _items[_index].key;
    _sync();
    _applyPlayback();
    _syncViewTimer();
    _after(_precacheAhead);
  }

  /// 남은 칸이 [ReelsPager.nearEndRemaining] 이하면 더 받으라고 알린다. 칸을 넘길 때, 처음 열 때, 목록이 길어졌을
  /// 때만 부른다. 같은 목록이 다시 들어올 때마다 부르면 새로 받은 것이 없어도 끝없이 되풀이한다.
  void _checkNearEnd() {
    final onNearEnd = widget.onNearEnd;
    if (onNearEnd == null || _items.isEmpty) return;
    if (_items.length - 1 - _index <= ReelsPager.nearEndRemaining) {
      _after(onNearEnd);
    }
  }

  /// 살려 둘 칸: 앞 한 칸, 지금, 뒤 두 칸의 영상. 나머지 재생기는 해제하고 없는 것은 만든다.
  void _sync() {
    final wanted = <String, ReelItem>{};
    if (_items.isNotEmpty) {
      final from = math.max(0, _index - ReelsPager._behind);
      final to = math.min(_items.length - 1, _index + ReelsPager._ahead);
      for (var i = from; i <= to; i++) {
        if (_items[i].isVideo) wanted[_items[i].key] = _items[i];
      }
    }
    for (final id in _players.keys.toList()) {
      if (wanted.containsKey(id)) continue;
      _playing.remove(id);
      _players.remove(id)!.dispose();
    }
    for (final item in wanted.values) {
      if (_players.containsKey(item.key)) continue;
      _create(item);
    }
  }

  void _create(ReelItem item) {
    final player = ref.read(reelPlayerFactoryProvider).create(item.videoUrl!);
    _players[item.key] = player;
    _guard(player.setMuted(_muted));
    player.initialize().then<void>((_) {
      // 그 사이 해제됐거나 같은 칸의 다른 재생기로 바뀌었으면 건드리지 않는다.
      if (!mounted || !identical(_players[item.key], player)) return;
      setState(() {});
      _applyPlayback();
    }, onError: (_) {});
  }

  /// 지금 칸만 재생한다. 멈춘 칸, 가려진 화면, 뒤로 간 앱은 모두 멈춘다.
  void _applyPlayback() {
    final shouldPlay = !_userPaused && _appActive && !_covered;
    for (final entry in _players.entries.toList()) {
      final player = entry.value;
      final want = shouldPlay && entry.key == _currentId && player.isReady;
      if (want) {
        if (_playing.add(entry.key)) _guard(player.play());
      } else if (_playing.remove(entry.key)) {
        _guard(player.pause());
      }
    }
  }

  void _guard(Future<void> call) => call.catchError((Object _) {});

  /// 지금 칸에서 본 기록 타이머를 맞춘다. 다른 화면이 위를 덮거나 앱이 뒤로 가면 취소하고, 다시 보이면 처음부터
  /// 센다. 같은 칸에서 이미 도는 타이머는 목록이 바뀌어도 다시 시작하지 않는다.
  void _syncViewTimer() {
    final id = _currentId;
    final visible = !_covered && _appActive;
    if (id == null || !visible || _viewed.contains(id)) {
      _cancelViewTimer();
      return;
    }
    if (_viewTimerId == id && (_viewTimer?.isActive ?? false)) return;
    _cancelViewTimer();
    _viewTimerId = id;
    _viewTimer = Timer(ReelsPager.viewDwell, () {
      if (!mounted) return;
      for (final item in _items) {
        if (item.key == id) {
          _viewed.add(id);
          widget.onViewed(item);
          return;
        }
      }
    });
  }

  void _cancelViewTimer() {
    _viewTimer?.cancel();
    _viewTimer = null;
    _viewTimerId = null;
  }

  /// 뒤 두 칸의 그림을 미리 받아 둔다(영상 칸은 첫 화면 그림이다).
  void _precacheAhead() {
    for (var i = _index + 1; i <= _index + ReelsPager._ahead; i++) {
      if (i < _items.length) {
        CoraNetworkPhoto.precache(context, _items[i].posterUrl);
      }
    }
  }

  void _onPageChanged(int index) {
    if (index == _index) return;
    setState(() {
      _index = index;
      _userPaused = false;
    });
    _activate();
    _checkNearEnd();
  }

  void _togglePause() {
    setState(() => _userPaused = !_userPaused);
    _applyPlayback();
  }

  void _toggleMute() {
    setState(() => _muted = !_muted);
    for (final player in _players.values) {
      _guard(player.setMuted(_muted));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_items.isEmpty) return const SizedBox.shrink();
    return ReelsPagerScope(
      muted: _muted,
      toggleMute: _toggleMute,
      child: NotificationListener<ScrollStartNotification>(
        onNotification: (n) {
          // 끌기를 시작한 칸. 놓을 때 몇 칸 갈지는 이 칸을 기준으로 정한다.
          if (n.depth == 0 && n.dragDetails != null) {
            _dragStart = (_page.page ?? _index.toDouble()).round();
          }
          return false;
        },
        child: PageView.builder(
          controller: _page,
          scrollDirection: Axis.vertical,
          // 칸 맞추기는 아래 물리가 직접 한다(기본 PageScrollPhysics가 덮지 않게 끈다).
          pageSnapping: false,
          physics: _ReelsPagePhysics(
            parent: const ClampingScrollPhysics(),
            startPage: () => _dragStart,
          ),
          itemCount: _items.length,
          onPageChanged: _onPageChanged,
          findChildIndexCallback: (key) {
            if (key is! ValueKey<String>) return null;
            final i = _items.indexWhere((e) => e.key == key.value);
            return i < 0 ? null : i;
          },
          itemBuilder: (context, i) {
            final item = _items[i];
            final player = _players[item.key];
            final current = i == _index;
            return _ReelCell(
              key: ValueKey(item.key),
              item: item,
              video: player != null && player.isReady
                  ? player.buildView()
                  : null,
              paused: current && _userPaused && item.isVideo,
              onTap: current && item.isVideo ? _togglePause : null,
              overlay: widget.overlayBuilder(context, item),
            );
          },
        ),
      ),
    );
  }
}

class _ReelCell extends StatelessWidget {
  const _ReelCell({
    super.key,
    required this.item,
    required this.video,
    required this.paused,
    required this.onTap,
    required this.overlay,
  });

  final ReelItem item;

  /// 준비된 영상 화면. 아직이거나 사진이면 null이라 첫 화면 그림만 보인다.
  final Widget? video;
  final bool paused;
  final VoidCallback? onTap;
  final Widget overlay;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return ColoredBox(
      color: c.scrim,
      child: Stack(
        fit: StackFit.expand,
        children: [
          CoraNetworkPhoto(url: item.posterUrl, background: c.scrim),
          ?video,
          // 아래 글자가 읽히도록 아래쪽을 어둡게 눕힌다.
          Positioned.fill(
            child: Align(
              alignment: Alignment.bottomCenter,
              child: FractionallySizedBox(
                widthFactor: 1,
                heightFactor: 0.55,
                child: const IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: CoraSwipeTokens.bottomScrim,
                        stops: CoraSwipeTokens.bottomScrimStops,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (onTap != null)
            Positioned.fill(
              child: Semantics(
                container: true,
                button: true,
                excludeSemantics: true,
                label: paused ? ReelsTexts.play : ReelsTexts.pause,
                onTap: onTap,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: onTap,
                ),
              ),
            ),
          overlay,
          if (paused) const Center(child: IgnorePointer(child: _PlayGlyph())),
        ],
      ),
    );
  }
}

/// 멈춘 칸 가운데의 재생 표시. 접근성 이름은 아래 누르는 영역이 가진다.
class _PlayGlyph extends StatelessWidget {
  const _PlayGlyph();

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: CustomPaint(
      size: const Size.square(64),
      painter: _PlayPainter(CoraSwipeTokens.actionIcon),
    ),
  );
}

class _PlayPainter extends CustomPainter {
  const _PlayPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawShadow(
      Path()
        ..moveTo(size.width * 0.34, size.height * 0.24)
        ..lineTo(size.width * 0.34, size.height * 0.76)
        ..lineTo(size.width * 0.78, size.height * 0.5)
        ..close(),
      CoraSwipeTokens.actionIconShadow,
      6,
      true,
    );
    canvas.drawPath(
      Path()
        ..moveTo(size.width * 0.34, size.height * 0.24)
        ..lineTo(size.width * 0.34, size.height * 0.76)
        ..lineTo(size.width * 0.78, size.height * 0.5)
        ..close(),
      Paint()..color = color,
    );
  }

  @override
  bool shouldRepaint(_PlayPainter old) => old.color != color;
}

/// 손을 뗀 뒤 다음 칸으로 갈지 정하고 [CoraMotion.reelSettleDuration] 동안 [CoraMotion.reelSettleCurve]로
/// 맞춘다. 끌기를 시작한 칸에서 화면 높이의 [CoraMotion.reelAdvanceFraction]만큼 끌었거나 놓을 때 속도가
/// [CoraMotion.reelFlingVelocity]를 넘으면 그 방향의 칸, 아니면 제자리다. 한 번에 한 칸만 간다.
class _ReelsPagePhysics extends ScrollPhysics {
  const _ReelsPagePhysics({super.parent, required this.startPage});

  /// 끌기를 시작한 칸 번호.
  final int Function() startPage;

  @override
  _ReelsPagePhysics applyTo(ScrollPhysics? ancestor) =>
      _ReelsPagePhysics(parent: buildParent(ancestor), startPage: startPage);

  @override
  Simulation? createBallisticSimulation(
    ScrollMetrics position,
    double velocity,
  ) {
    // 끝을 넘어 당긴 경우는 부모(제자리 복귀)에 맡긴다.
    if ((velocity <= 0 && position.pixels <= position.minScrollExtent) ||
        (velocity >= 0 && position.pixels >= position.maxScrollExtent)) {
      return super.createBallisticSimulation(position, velocity);
    }
    final extent = position.viewportDimension;
    final lastPage = (position.maxScrollExtent / extent).round();
    final start = startPage().clamp(0, lastPage);
    final dragged = position.pixels / extent - start;
    var target = start;
    if (velocity.abs() > CoraMotion.reelFlingVelocity) {
      target += velocity > 0 ? 1 : -1;
    } else if (dragged >= CoraMotion.reelAdvanceFraction) {
      target += 1;
    } else if (dragged <= -CoraMotion.reelAdvanceFraction) {
      target -= 1;
    }
    final to = target.clamp(0, lastPage) * extent;
    final tolerance = toleranceFor(position);
    if ((to - position.pixels).abs() < tolerance.distance) return null;
    return _SettleSimulation(
      from: position.pixels,
      to: to,
      tolerance: tolerance,
    );
  }

  @override
  bool get allowImplicitScrolling => false;
}

class _SettleSimulation extends Simulation {
  _SettleSimulation({required this.from, required this.to, super.tolerance});

  final double from;
  final double to;

  static final _seconds =
      CoraMotion.reelSettleDuration.inMicroseconds /
      Duration.microsecondsPerSecond;

  @override
  double x(double time) {
    final t = (time / _seconds).clamp(0.0, 1.0);
    return from + (to - from) * CoraMotion.reelSettleCurve.transform(t);
  }

  @override
  double dx(double time) {
    const h = 1e-4;
    return (x(time + h) - x(time - h)) / (2 * h);
  }

  @override
  bool isDone(double time) => time >= _seconds;
}

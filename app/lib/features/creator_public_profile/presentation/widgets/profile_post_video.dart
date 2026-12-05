import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/ui/cora_network_photo.dart';
import '../../../reels/domain/reel_player.dart';

/// 프로필(B5)의 영상 게시물: 첫 화면 그림 위에 영상을 소리 없이 반복 재생한다. 칸의 절반 이상이 스크롤 영역에
/// 보일 때만 재생하고, 벗어나거나 다른 화면이 위를 덮거나 앱이 뒤로 가면 멈춘다. 재생기는 처음 보일 때 만들고
/// 화면에서 빠지면 해제한다. 칸의 크기는 부모가 정한다(4:5).
class ProfilePostVideo extends ConsumerStatefulWidget {
  const ProfilePostVideo({
    super.key,
    required this.videoUrl,
    required this.posterUrl,
    this.background,
  });

  final String videoUrl;
  final String? posterUrl;
  final Color? background;

  /// 칸의 이만큼(비율) 이상이 보여야 재생한다.
  static const visibleFraction = 0.5;

  @override
  ConsumerState<ProfilePostVideo> createState() => _ProfilePostVideoState();
}

class _ProfilePostVideoState extends ConsumerState<ProfilePostVideo>
    with WidgetsBindingObserver {
  ReelPlayer? _player;
  ScrollPosition? _position;
  bool _visible = false;
  bool _covered = false;
  bool _appActive = true;
  bool _playing = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final position = Scrollable.maybeOf(context)?.position;
    if (!identical(position, _position)) {
      _position?.removeListener(_check);
      _position = position?..addListener(_check);
    }
    final covered = !TickerMode.valuesOf(context).enabled;
    if (covered != _covered) {
      _covered = covered;
      _apply();
    }
  }

  @override
  void didUpdateWidget(ProfilePostVideo oldWidget) {
    super.didUpdateWidget(oldWidget);
    // 같은 State가 다른 영상 칸으로 이어지면(키가 없는 목록에서 앞 칸이 빠질 때) 옛 영상이 계속 도는 일이 없도록 재생기를 새로 만든다.
    if (oldWidget.videoUrl != widget.videoUrl) {
      _player?.dispose();
      _player = null;
      _playing = false;
      _apply();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final active = state == AppLifecycleState.resumed;
    if (active == _appActive) return;
    _appActive = active;
    _apply();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _position?.removeListener(_check);
    _player?.dispose();
    _player = null;
    super.dispose();
  }

  /// 칸이 스크롤 영역 안에서 충분히 보이는지 다시 보고 재생을 맞춘다.
  void _check() {
    if (!mounted) return;
    final visible = _isVisible();
    if (visible == _visible) return;
    _visible = visible;
    _apply();
  }

  bool _isVisible() {
    final box = context.findRenderObject();
    final scrollable = Scrollable.maybeOf(context);
    if (box is! RenderBox || !box.attached || !box.hasSize) return false;
    if (scrollable == null) return true;
    final area = scrollable.context.findRenderObject();
    if (area is! RenderBox || !area.hasSize) return false;
    final top = box.localToGlobal(Offset.zero, ancestor: area).dy;
    final overlap =
        math.min(top + box.size.height, area.size.height) - math.max(top, 0);
    return overlap >= box.size.height * ProfilePostVideo.visibleFraction;
  }

  void _apply() {
    final want = _visible && !_covered && _appActive;
    if (want) {
      final player = _player ?? _create();
      if (player.isReady && !_playing) {
        _playing = true;
        player.play().catchError((Object _) {});
      }
    } else if (_playing) {
      _playing = false;
      _player?.pause().catchError((Object _) {});
    }
  }

  ReelPlayer _create() {
    final player = ref.read(reelPlayerFactoryProvider).create(widget.videoUrl);
    _player = player;
    player.setMuted(true).catchError((Object _) {});
    player.initialize().then<void>((_) {
      if (!mounted || !identical(_player, player)) return;
      setState(() {});
      _apply();
    }, onError: (_) {});
    return player;
  }

  @override
  Widget build(BuildContext context) {
    // 레이아웃이 끝난 뒤 보이는지 본다(처음 그려질 때와 내용 길이가 바뀔 때는 스크롤 알림이 오지 않는다).
    WidgetsBinding.instance.addPostFrameCallback((_) => _check());
    final player = _player;
    return Stack(
      fit: StackFit.expand,
      children: [
        CoraNetworkPhoto(url: widget.posterUrl, background: widget.background),
        if (player != null && player.isReady) player.buildView(),
      ],
    );
  }
}

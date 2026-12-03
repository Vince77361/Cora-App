import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_motion.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_step_header.dart';
import '../../../reels/domain/reel_item.dart';
import '../../../reels/domain/reel_player.dart';
import '../../../reels/presentation/widgets/reel_overlay.dart';
import '../../../reels/presentation/widgets/reels_pager.dart';

/// 릴스 넘기기 견본(포트폴리오·릴스 계획 Task 7 Step 5). 영상 3칸·사진 3칸을 한 칸씩 세로로 넘겨 본다. 개발 서버가
/// 시드 영상을 내려 주지 않으므로 영상은 색 칸을 돌리는 가짜 재생기이고 네트워크를 쓰지 않는다. 넘김 값(끝나는 시간,
/// 곡선, 넘기는 기준)은 `CoraMotion`의 제안값이고, 소유자가 이 화면에서 확인하고 고친다(R20).
///
/// 아래 줄은 지금 살아 있는 재생기 수다. 빠르게 연달아 넘겨도 4개를 넘지 않아야 한다.
class ReelsDemoPage extends StatefulWidget {
  const ReelsDemoPage({super.key});

  @override
  State<ReelsDemoPage> createState() => _ReelsDemoPageState();
}

class _ReelsDemoPageState extends State<ReelsDemoPage> {
  final _factory = _DemoReelPlayerFactory();

  /// 영상 3칸과 사진 3칸을 번갈아. 사진은 주소가 없어 그림 자리에 색 칸을 얹는다.
  static final _items = [
    for (var i = 0; i < 6; i++)
      ReelItem(
        postId: 'demo$i',
        kind: i.isEven ? ReelKind.video : ReelKind.photo,
        videoUrl: i.isEven ? 'demo://video/$i' : null,
        posterUrl: '',
        durationSec: i.isEven ? 20 + i * 5 : null,
        caption: i.isEven ? '견본 영상 ${i + 1}번이에요' : '견본 사진 ${i + 1}번이에요',
        creator: ReelCreator(
          creatorId: 'demo-creator-$i',
          displayName: '견본 크리에이터 ${i + 1}',
          followers: 1200 + i * 700,
        ),
      ),
  ];

  @override
  void dispose() {
    _factory.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return ProviderScope(
      overrides: [reelPlayerFactoryProvider.overrideWithValue(_factory)],
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              SizedBox(
                height: 64,
                child: Padding(
                  padding: const EdgeInsets.only(left: 8),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: CoraBackButton(onPressed: () => context.pop()),
                  ),
                ),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(CoraRadius.xxl),
                    child: ReelsPager(
                      items: _items,
                      onViewed: (_) {},
                      overlayBuilder: (context, item) => Stack(
                        fit: StackFit.expand,
                        children: [
                          if (!item.isVideo)
                            IgnorePointer(
                              child: ColoredBox(color: _tone(item.postId)),
                            ),
                          ReelOverlay(
                            item: item,
                            onPropose: () {},
                            onMore: () {},
                            onOpenCreator: () {},
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(24, 12, 24, bottom + 16),
                child: ValueListenableBuilder<int>(
                  valueListenable: _factory.alive,
                  builder: (context, alive, _) => Text(
                    '넘김 끝 ${CoraMotion.reelSettleDuration.inMilliseconds}ms '
                    'easeOutCubic, 화면 높이 '
                    '${(CoraMotion.reelAdvanceFraction * 100).round()}% 또는 '
                    '빠른 손짓이면 다음 칸\n살아 있는 재생기 $alive개',
                    style: CoraTextStyles.caption.copyWith(
                      color: c.textSecondary,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  static Color _tone(String postId) {
    final n = int.parse(postId.substring(4));
    return HSLColor.fromAHSL(1, (n * 67) % 360.0, 0.45, 0.30).toColor();
  }
}

/// 색 칸을 돌리는 가짜 재생기. 재생 중이면 칸의 색이 흐르고, 멈추면 멈춘다. 소리 상태도 글자로 보인다.
class _DemoReelPlayer implements ReelPlayer {
  _DemoReelPlayer(this.url, this._onDispose);

  final String url;
  final VoidCallback _onDispose;
  final playing = ValueNotifier<bool>(false);
  final muted = ValueNotifier<bool>(true);
  bool _ready = false;
  bool _disposed = false;

  @override
  Future<void> initialize() async {
    // 네트워크로 여는 시간을 흉내 낸다. 첫 화면 그림 위로 영상이 겹쳐 뜨는 순간을 볼 수 있다.
    await Future<void>.delayed(const Duration(milliseconds: 250));
    _ready = true;
  }

  @override
  bool get isReady => _ready && !_disposed;

  @override
  Future<void> play() async => playing.value = true;

  @override
  Future<void> pause() async => playing.value = false;

  @override
  Future<void> setMuted(bool value) async => muted.value = value;

  @override
  Widget buildView() => _DemoFrame(player: this);

  @override
  void dispose() {
    _disposed = true;
    _onDispose();
    // 그려지는 중일 수 있어 알림 객체는 다음 프레임 뒤에 닫는다.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      playing.dispose();
      muted.dispose();
    });
  }
}

class _DemoReelPlayerFactory implements ReelPlayerFactory {
  final alive = ValueNotifier<int>(0);
  bool _closed = false;

  /// 화면을 떠날 때 부른다. 그 뒤에 늦게 오는 프레임 콜백은 아무것도 하지 않는다.
  void close() {
    _closed = true;
    alive.dispose();
  }

  // 만들고 해제하는 일은 화면을 그리는 중에 일어난다. 수는 프레임이 끝난 뒤에 올린다.
  void _bump(int by) => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!_closed) alive.value += by;
  });

  @override
  ReelPlayer create(String url) {
    _bump(1);
    return _DemoReelPlayer(url, () => _bump(-1));
  }
}

class _DemoFrame extends StatefulWidget {
  const _DemoFrame({required this.player});

  final _DemoReelPlayer player;

  @override
  State<_DemoFrame> createState() => _DemoFrameState();
}

class _DemoFrameState extends State<_DemoFrame>
    with SingleTickerProviderStateMixin {
  late final AnimationController _flow = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 3),
  );

  @override
  void initState() {
    super.initState();
    widget.player.playing.addListener(_sync);
    _sync();
  }

  void _sync() {
    if (widget.player.playing.value) {
      _flow.repeat();
    } else {
      _flow.stop();
    }
  }

  @override
  void dispose() {
    widget.player.playing.removeListener(_sync);
    _flow.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final n = int.parse(widget.player.url.split('/').last);
    final hue = (n * 67) % 360.0;
    return AnimatedBuilder(
      animation: _flow,
      builder: (context, _) {
        final t = _flow.value;
        return DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment(-1, -1 + 2 * t),
              end: Alignment(1, 1 - 2 * t),
              colors: [
                HSLColor.fromAHSL(1, hue, 0.55, 0.28).toColor(),
                HSLColor.fromAHSL(1, (hue + 50) % 360, 0.55, 0.45).toColor(),
              ],
            ),
          ),
          child: Align(
            alignment: const Alignment(0, -0.5),
            child: ValueListenableBuilder<bool>(
              valueListenable: widget.player.muted,
              builder: (context, muted, _) => Text(
                '영상 ${n + 1}\n${widget.player.playing.value ? '재생 중' : '멈춤'}'
                ' · ${muted ? '소리 꺼짐' : '소리 켜짐'}',
                textAlign: TextAlign.center,
                style: CoraTextStyles.heading.copyWith(
                  color: context.colors.onPhoto,
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

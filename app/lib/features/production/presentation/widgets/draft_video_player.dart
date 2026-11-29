// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_production_tokens.dart';
import '../../domain/draft_comment.dart';
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';
import 'comment_list.dart';
import 'comment_scrubber.dart';
import 'draft_playback.dart';

/// 영상 편 하나의 검토 화면(캔버스 14의 영상 칸, 재생 막대, 댓글 목록): 서명 주소를 스트리밍 재생하고, 재생·멈춤, 막대
/// 끌기, 막대 위 댓글 표시를 보인다. 표시나 목록의 댓글을 누르면 그 초로 가서 멈춘다.
///
/// 주소([url])가 바뀌면(1시간 서명 주소를 새로 받았을 때) 보던 위치와 재생 상태를 지키고 새 주소로 잇는다.
class DraftVideoSection extends ConsumerStatefulWidget {
  const DraftVideoSection({
    super.key,
    required this.url,
    required this.durationSec,
    required this.comments,
    required this.selected,
    required this.initialSecond,
    required this.onSecond,
    required this.onSelect,
    required this.onPlaybackError,
  });

  final String url;

  /// 서버가 아는 영상 길이(초). 재생기가 길이를 읽기 전에 막대를 그리는 데 쓴다.
  final int durationSec;

  /// 이 편의 영상 댓글(초 위치).
  final List<DraftComment> comments;
  final DraftComment? selected;
  final int initialSecond;

  /// 멈춘 초가 바뀌었다. 댓글 입력란이 그 시각을 안내한다.
  final ValueChanged<int> onSecond;
  final ValueChanged<DraftComment> onSelect;

  /// 재생 오류(주소 만료 403 등). 한 번 알린다.
  final VoidCallback onPlaybackError;

  @override
  ConsumerState<DraftVideoSection> createState() => _DraftVideoSectionState();
}

class _DraftVideoSectionState extends ConsumerState<DraftVideoSection> {
  late DraftPlayback _playback;
  bool _errorReported = false;
  int _lastSecond = 0;

  /// 새 재생기가 열려 그 위치로 가는 동안 보이던 위치(없으면 재생기의 위치를 그대로 쓴다). 새 재생기는 열린 직후
  /// 위치가 0이라 그대로 그리면 잠깐 `0:00`으로 보이고 입력란 힌트도 0초로 돌아간다.
  Duration? _resumeAt;

  Duration get _shownPosition => _resumeAt ?? _playback.position;

  @override
  void initState() {
    super.initState();
    _playback = _create(widget.url);
    _start(_playback, Duration(seconds: widget.initialSecond), false);
  }

  DraftPlayback _create(String url) =>
      ref.read(draftPlaybackFactoryProvider)(url)..addListener(_onChange);

  /// 재생기를 열고 [startAt]으로 간다. [playAfter]면 이어서 재생한다. 그 사이 주소가 또 바뀌었으면 손을 떼고 둔다.
  void _start(DraftPlayback p, Duration startAt, bool playAfter) {
    _resumeAt = startAt > Duration.zero ? startAt : null;
    unawaited(() async {
      // 빌드 도중에 재생기가 알리면 상태를 바꿀 수 없으니 한 박자 쉬고 시작한다.
      await Future<void>.value();
      if (!mounted || !identical(p, _playback)) return;
      try {
        await p.initialize();
        if (!mounted || !identical(p, _playback)) return;
        if (startAt > Duration.zero) await p.seekTo(startAt);
      } finally {
        // 가야 할 위치에 닿았다(또는 못 갔다). 이제부터는 재생기가 말하는 위치를 따른다.
        if (mounted && identical(p, _playback) && _resumeAt != null) {
          setState(() => _resumeAt = null);
        }
      }
      if (!mounted || !identical(p, _playback)) return;
      if (playAfter) await p.play();
    }());
  }

  @override
  void didUpdateWidget(DraftVideoSection old) {
    super.didUpdateWidget(old);
    if (old.url != widget.url) {
      final position = _shownPosition;
      final playing = _playback.playing;
      final previous = _playback;
      previous.removeListener(_onChange);
      _errorReported = false;
      _playback = _create(widget.url);
      _start(_playback, position, playing);
      // 새 재생기가 자리 잡은 뒤에 옛 재생기를 닫는다(화면이 닫힌 컨트롤러를 그리지 않게).
      WidgetsBinding.instance.addPostFrameCallback((_) => previous.dispose());
    }
  }

  void _onChange() {
    if (!mounted) return;
    setState(() {});
    // 보던 위치로 가는 중에 재생기가 알리는 0초는 사용자가 옮긴 위치가 아니다.
    if (_resumeAt != null) return;
    final second = _playback.position.inSeconds;
    if (second != _lastSecond) {
      _lastSecond = second;
      widget.onSecond(second);
    }
    if (_playback.error != null && !_errorReported) {
      _errorReported = true;
      widget.onPlaybackError();
    }
  }

  @override
  void dispose() {
    _playback.removeListener(_onChange);
    _playback.dispose();
    super.dispose();
  }

  Duration get _duration =>
      _playback.ready && _playback.duration > Duration.zero
      ? _playback.duration
      : Duration(seconds: widget.durationSec);

  Future<void> _toggle() async {
    if (!_playback.ready) return;
    if (_playback.playing) {
      await _playback.pause();
    } else {
      await _playback.play();
    }
  }

  /// 그 초로 가서 멈춘다.
  Future<void> _seekToSecond(int second) async {
    _resumeAt = null;
    await _playback.pause();
    await _playback.seekTo(Duration(seconds: second));
    _lastSecond = second;
    widget.onSecond(second);
  }

  void _pick(DraftComment comment) {
    widget.onSelect(comment);
    final second = comment.anchor.position ?? 0;
    unawaited(_seekToSecond(second));
  }

  List<ScrubberMark> _marks() {
    final counts = <int, int>{};
    for (final c in widget.comments) {
      final s = c.anchor.position ?? 0;
      counts[s] = (counts[s] ?? 0) + 1;
    }
    final seconds = counts.keys.toList()..sort();
    return [
      for (final s in seconds) ScrubberMark(second: s, count: counts[s]!),
    ];
  }

  void _onMarkTap(ScrubberMark mark) {
    final here = [
      for (final c in widget.comments)
        if ((c.anchor.position ?? 0) == mark.second) c,
    ];
    if (here.isEmpty) return;
    // 이미 이 초의 댓글을 골랐으면 같은 초의 다음 댓글로 넘어간다.
    final current = here.indexWhere((c) => c.id == widget.selected?.id);
    _pick(here[(current + 1) % here.length]);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final selected = widget.selected;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 300,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(color: c.photoPlaceholder),
              if (_playback.ready) Center(child: _playback.buildView()),
              // 영상 칸 전체가 재생·멈춤 버튼이다. 스크린 리더에는 지금 할 수 있는 동작(`재생`/`일시정지`)을 읽는다.
              Semantics(
                container: true,
                button: true,
                enabled: _playback.ready,
                label: _playback.playing
                    ? DraftTexts.pauseLabel
                    : DraftTexts.playLabel,
                onTap: _toggle,
                child: ExcludeSemantics(
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: _toggle,
                    child: const SizedBox.expand(),
                  ),
                ),
              ),
              Positioned(
                left: 14,
                top: 12,
                child: IgnorePointer(
                  child: Text(
                    timecode(_shownPosition.inSeconds),
                    style: canvasText(14, FontWeight.w500, c.onPhoto).copyWith(
                      shadows: const [
                        Shadow(
                          color: CoraProductionTokens.timeShadow,
                          blurRadius: 6,
                          offset: Offset(0, 1),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (_playback.ready && !_playback.playing)
                Center(
                  child: IgnorePointer(
                    child: ExcludeSemantics(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: c.photoChip,
                          shape: BoxShape.circle,
                        ),
                        child: SizedBox(
                          width: 56,
                          height: 56,
                          child: Icon(
                            Icons.play_arrow_rounded,
                            size: 32,
                            color: c.onPhotoChip,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              if (selected != null)
                Positioned(
                  left: 16,
                  right: 56,
                  bottom: 16,
                  child: _SelectedBubble(comment: selected),
                ),
            ],
          ),
        ),
        CommentScrubber(
          duration: _duration,
          position: _shownPosition,
          marks: _marks(),
          selectedSecond: selected?.anchor.position,
          onSeek: (d) {
            _resumeAt = null;
            unawaited(_playback.seekTo(d));
            _lastSecond = d.inSeconds;
            widget.onSecond(d.inSeconds);
          },
          onMarkTap: _onMarkTap,
        ),
        CommentList(
          comments: widget.comments,
          selectedId: selected?.id,
          onTap: _pick,
        ),
      ],
    );
  }
}

/// 영상(또는 사진) 위의 고른 댓글 상자(캔버스: 왼쪽 16, 오른쪽 56, 아래 16, 안쪽 12·14, 모서리 18·18·18·6).
class SelectedCommentBubble extends StatelessWidget {
  const SelectedCommentBubble({super.key, required this.comment});

  final DraftComment comment;

  @override
  Widget build(BuildContext context) => _SelectedBubble(comment: comment);
}

class _SelectedBubble extends StatelessWidget {
  const _SelectedBubble({required this.comment});

  final DraftComment comment;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      liveRegion: true,
      child: DecoratedBox(
        decoration: const BoxDecoration(
          color: CoraProductionTokens.commentBubble,
          borderRadius: BorderRadius.only(
            topLeft: Radius.circular(18),
            topRight: Radius.circular(18),
            bottomRight: Radius.circular(18),
            bottomLeft: Radius.circular(6),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                commentHeader(comment),
                style: canvasText(
                  12,
                  FontWeight.w500,
                  CoraProductionTokens.onCommentBubble,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                comment.text,
                style: canvasText(
                  15,
                  FontWeight.w400,
                  CoraProductionTokens.onCommentBubble,
                  height: 1.5,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

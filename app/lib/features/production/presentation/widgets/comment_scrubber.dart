// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';

/// 재생 막대 위의 댓글 표시 하나. 같은 초에 댓글이 여럿이면 한 점과 수([count])다.
class ScrubberMark {
  const ScrubberMark({required this.second, required this.count});

  final int second;
  final int count;
}

/// 14의 재생 막대(캔버스 `margin: 18px 16px 0; height: 60`): 높이 48의 둥근 막대, 막대 위 댓글 표시, 고른 댓글을 두른
/// 64 x 60의 라임 고리. 누르거나 끌면 그 시각으로 간다. 캔버스는 영상 프레임 조각을 막대 바탕으로 깔지만, 서명 주소의
/// 영상에서 프레임을 뽑을 방법이 새 패키지 없이는 없어 바탕은 색으로 채운다.
class CommentScrubber extends StatelessWidget {
  const CommentScrubber({
    super.key,
    required this.duration,
    required this.position,
    required this.marks,
    required this.selectedSecond,
    required this.onSeek,
    required this.onMarkTap,
  });

  final Duration duration;
  final Duration position;
  final List<ScrubberMark> marks;

  /// 고른 댓글의 초. 없으면 고리를 그리지 않는다.
  final int? selectedSecond;
  final ValueChanged<Duration> onSeek;
  final ValueChanged<ScrubberMark> onMarkTap;

  double _fraction(int milliseconds) => duration.inMilliseconds <= 0
      ? 0
      : (milliseconds / duration.inMilliseconds).clamp(0.0, 1.0);

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 18, 16, 0),
      child: SizedBox(
        height: 60,
        child: LayoutBuilder(
          builder: (context, box) {
            final width = box.maxWidth;
            double x(int ms) => _fraction(ms) * width;
            void seekAt(double dx) => onSeek(
              Duration(
                milliseconds:
                    (dx.clamp(0.0, width) / width * duration.inMilliseconds)
                        .round(),
              ),
            );
            final played = x(position.inMilliseconds);
            final ringLeft = selectedSecond == null
                ? 0.0
                : (x(selectedSecond! * 1000) - 32)
                      .clamp(0.0, math.max(0.0, width - 64))
                      .toDouble();
            return Stack(
              clipBehavior: Clip.none,
              children: [
                Positioned(
                  left: 0,
                  right: 0,
                  top: 6,
                  height: 48,
                  child: Semantics(
                    container: true,
                    slider: true,
                    label: DraftTexts.scrubberLabel,
                    value: timecode(position.inSeconds),
                    // 스크린 리더로 5초씩 앞뒤로 옮긴다.
                    increasedValue: timecode(
                      math.min(duration.inSeconds, position.inSeconds + 5),
                    ),
                    decreasedValue: timecode(
                      math.max(0, position.inSeconds - 5),
                    ),
                    onIncrease: () => onSeek(
                      Duration(
                        seconds: math.min(
                          duration.inSeconds,
                          position.inSeconds + 5,
                        ),
                      ),
                    ),
                    onDecrease: () => onSeek(
                      Duration(seconds: math.max(0, position.inSeconds - 5)),
                    ),
                    child: GestureDetector(
                      key: const ValueKey('scrubber-track'),
                      behavior: HitTestBehavior.opaque,
                      onTapDown: (d) => seekAt(d.localPosition.dx),
                      onHorizontalDragStart: (d) => seekAt(d.localPosition.dx),
                      onHorizontalDragUpdate: (d) => seekAt(d.localPosition.dx),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: Stack(
                          children: [
                            Positioned.fill(
                              child: ColoredBox(color: c.surface),
                            ),
                            Positioned(
                              left: 0,
                              top: 0,
                              bottom: 0,
                              width: played,
                              child: ColoredBox(color: c.line),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                if (selectedSecond != null)
                  Positioned(
                    left: ringLeft,
                    top: 0,
                    width: 64,
                    height: 60,
                    child: IgnorePointer(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: c.accent, width: 4),
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  left: math.max(0.0, played - 1),
                  top: 2,
                  width: 2,
                  height: 56,
                  child: IgnorePointer(child: ColoredBox(color: c.text)),
                ),
                for (final m in marks)
                  Positioned(
                    left: x(m.second * 1000) - 22,
                    top: 6,
                    width: 44,
                    height: 48,
                    child: _Mark(mark: m, onTap: () => onMarkTap(m)),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _Mark extends StatelessWidget {
  const _Mark({required this.mark, required this.onTap});

  final ScrubberMark mark;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final label = mark.count > 1
        ? '${timecode(mark.second)} 구간 댓글 ${mark.count}개 보기'
        : '${timecode(mark.second)} 구간 댓글 보기';
    final multi = mark.count > 1;
    return Semantics(
      container: true,
      button: true,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Center(
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.text,
                shape: BoxShape.circle,
                border: Border.all(color: c.background, width: 2),
              ),
              child: SizedBox(
                width: multi ? 22 : 12,
                height: multi ? 22 : 12,
                child: multi
                    ? Center(
                        child: Text(
                          '${mark.count}',
                          style: canvasText(
                            11,
                            FontWeight.w700,
                            c.background,
                            height: 1,
                          ),
                        ),
                      )
                    : null,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

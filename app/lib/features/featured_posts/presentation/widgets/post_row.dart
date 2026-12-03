import 'dart:math' as math;
import 'dart:ui' show PathMetric;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_featured_post_tokens.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../domain/featured_post.dart';
import '../featured_posts_text.dart';
import 'featured_post_icon.dart';

/// 대표 게시물 칸(캔버스 M19G6Empty·Full·Sheet·Personal). 번호를 2열로 놓은 격자이고 게시물이 없는 번호는 점선 빈 틀이다.
/// 칸 수는 한도([FeaturedPostLimits.maxPosts])만큼이고, 한도가 4였을 때 4개를 골라 둔 크리에이터는 넘치는 칸이 하나 더 붙는다
/// (남에게 보이지 않아 흐리게 보이고 줄 아래에 안내가 붙는다). 게시물 칸을 꾹 눌러 다른 칸에 놓으면 그 자리로 옮겨진다
/// (나머지는 한 칸씩 밀린다).
///
/// [cellHeight]는 보통 232, 개인 계정 안내가 위에 있을 때 200이다. [selectedIndex] 칸에는 시트가 열린 동안 라임 고리가 둘린다.
class FeaturedPostGrid extends StatelessWidget {
  const FeaturedPostGrid({
    super.key,
    required this.items,
    required this.onTap,
    required this.onReorder,
    this.selectedIndex,
    this.cellHeight = defaultCellHeight,
  });

  final List<FeaturedPost> items;
  final int? selectedIndex;
  final double cellHeight;

  /// 게시물 칸을 눌렀다(시트를 연다).
  final ValueChanged<int> onTap;

  /// [from]번째 게시물을 [to]번째 자리로 옮긴다.
  final void Function(int from, int to) onReorder;

  static const double defaultCellHeight = 232;
  static const double personalCellHeight = 200;
  static const double gap = 10;

  /// 이 번호(0부터)의 칸이 한도를 넘어 남에게 보이지 않는다. 서버의 `hidden`이 아니라 자리로 정하는 것은 끌어 순서를
  /// 바꾸면 어느 게시물이 넘치는지가 달라지기 때문이다.
  static bool isHiddenIndex(int index) => index >= FeaturedPostLimits.maxPosts;

  @override
  Widget build(BuildContext context) {
    final slots = math.max(FeaturedPostLimits.maxPosts, items.length);
    Widget cell(int i) => _GridCell(
      index: i,
      post: i < items.length ? items[i] : null,
      height: cellHeight,
      selected: selectedIndex == i,
      hidden: isHiddenIndex(i),
      onTap: () => onTap(i),
      onDrop: (from) => onReorder(from, math.min(i, items.length - 1)),
    );
    final c = context.colors;
    final rows = <Widget>[];
    for (var start = 0; start < slots; start += 2) {
      if (start > 0) rows.add(const SizedBox(height: gap));
      rows.add(
        Row(
          spacing: gap,
          children: [
            Expanded(child: cell(start)),
            // 칸이 홀수 개이면 마지막 줄의 오른쪽은 비워 왼쪽 칸이 한 칸 너비를 지킨다.
            if (start + 1 < slots)
              Expanded(child: cell(start + 1))
            else
              const Expanded(child: SizedBox.shrink()),
          ],
        ),
      );
      // 넘치는 칸이 이 줄에 있으면 줄 아래에 안내를 붙인다.
      final hiddenInRow = [
        start,
        start + 1,
      ].any((i) => i < items.length && isHiddenIndex(i));
      if (hiddenInRow) {
        rows.add(
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
            child: Text(
              FeaturedPostsText.hiddenPostHint,
              style: CoraTextStyles.fieldLabel.copyWith(color: c.textSecondary),
            ),
          ),
        );
      }
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: rows,
    );
  }
}

class _GridCell extends StatelessWidget {
  const _GridCell({
    required this.index,
    required this.post,
    required this.height,
    required this.selected,
    required this.hidden,
    required this.onTap,
    required this.onDrop,
  });

  final int index;
  final FeaturedPost? post;
  final double height;
  final bool selected;
  final bool hidden;
  final VoidCallback onTap;
  final ValueChanged<int> onDrop;

  @override
  Widget build(BuildContext context) {
    final filled = post;
    return DragTarget<int>(
      onWillAcceptWithDetails: (details) => details.data != index,
      onAcceptWithDetails: (details) => onDrop(details.data),
      builder: (context, candidates, rejected) {
        final hovering = candidates.isNotEmpty;
        if (filled == null) {
          return _EmptySlot(
            number: index + 1,
            height: height,
            highlighted: hovering,
          );
        }
        return LayoutBuilder(
          builder: (context, box) {
            Widget card({bool ring = false}) => _PostCard(
              post: filled,
              number: index + 1,
              height: height,
              ring: ring,
              hidden: hidden,
            );
            return LongPressDraggable<int>(
              data: index,
              feedback: Material(
                color: Colors.transparent,
                child: SizedBox(
                  width: box.maxWidth,
                  height: height,
                  child: Opacity(opacity: 0.92, child: card(ring: true)),
                ),
              ),
              childWhenDragging: Opacity(opacity: 0.35, child: card()),
              child: Semantics(
                container: true,
                button: true,
                label:
                    '${FeaturedPostsText.postNumber(index + 1)}, '
                    '${filled.caption ?? ''}'
                    '${filled.isVideo ? ', ${_lengthLabel(filled)}' : ''}'
                    '${filled.underReview ? ', ${FeaturedPostsText.underReview}' : ''}'
                    '${hidden ? ', ${FeaturedPostsText.hiddenPostHint}' : ''}',
                onTap: onTap,
                child: ExcludeSemantics(
                  child: CoraPressable(
                    onTap: onTap,
                    child: card(ring: selected || hovering),
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

/// 게시물이 있는 칸: 사진, 아래 그라데이션과 한 줄, 왼쪽 위 번호와 출처 표지, 오른쪽 위 점 셋.
class _PostCard extends StatelessWidget {
  const _PostCard({
    required this.post,
    required this.number,
    required this.height,
    required this.ring,
    required this.hidden,
  });

  final FeaturedPost post;
  final int number;
  final double height;
  final bool ring;

  /// 한도를 넘어 남에게 보이지 않는 줄. 위를 흐리게 덮는다.
  final bool hidden;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bytes = post.previewBytes;
    return SizedBox(
      height: height,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(CoraRadius.lg),
          boxShadow: ring
              ? [BoxShadow(color: c.accent, spreadRadius: 3)]
              : const [],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(CoraRadius.lg),
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (bytes != null)
                ColoredBox(
                  color: c.avatarPlaceholder,
                  child: Image.memory(
                    bytes,
                    fit: BoxFit.cover,
                    gaplessPlayback: true,
                    excludeFromSemantics: true,
                    errorBuilder: (context, error, stack) =>
                        const SizedBox.expand(),
                  ),
                )
              else
                CoraNetworkPhoto(
                  url: post.photoUrl,
                  background: c.avatarPlaceholder,
                ),
              const Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                height: 100,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        CoraFeaturedPostTokens.photoScrimStart,
                        CoraFeaturedPostTokens.photoScrimEnd,
                      ],
                    ),
                  ),
                ),
              ),
              Positioned(
                left: 8,
                top: 8,
                child: Row(
                  spacing: 5,
                  children: [
                    _NumberDot(number: number, filled: true),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: c.photoChip,
                        borderRadius: BorderRadius.circular(CoraRadius.pill),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        child: Text(
                          switch (post.source) {
                            FeaturedPostSource.instagram =>
                              FeaturedPostsText.badgeInstagram,
                            FeaturedPostSource.gallery =>
                              FeaturedPostsText.badgeGallery,
                            FeaturedPostSource.naverBlog =>
                              FeaturedPostsText.badgeBlog,
                          },
                          style: CoraTextStyles.caption.copyWith(
                            fontSize: 11,
                            color: c.onPhotoChip,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              // [제안] 캔버스 밖: 영상 게시물의 길이 표지. 번호·출처 줄 아래에 같은 칩 모양으로 둔다.
              if (post.isVideo)
                Positioned(
                  left: 8,
                  top: 44,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: c.photoChip,
                      borderRadius: BorderRadius.circular(CoraRadius.pill),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      child: Text(
                        _lengthLabel(post),
                        style: CoraTextStyles.caption.copyWith(
                          fontSize: 11,
                          color: c.onPhotoChip,
                        ),
                      ),
                    ),
                  ),
                ),
              Positioned(
                right: 8,
                top: 8,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.photoScrim,
                    shape: BoxShape.circle,
                  ),
                  child: SizedBox.square(
                    dimension: 30,
                    child: Center(
                      child: FeaturedPostIcon(
                        FeaturedPostGlyph.dots,
                        size: 18,
                        color: c.onPhoto,
                      ),
                    ),
                  ),
                ),
              ),
              Positioned(
                left: 10,
                right: 10,
                bottom: 8,
                child: Text(
                  post.caption ?? '',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: CoraTextStyles.label.copyWith(
                    color: c.onPhoto,
                    shadows: const [
                      Shadow(
                        color: CoraFeaturedPostTokens.captionShadow,
                        offset: Offset(0, 1),
                        blurRadius: 4,
                      ),
                    ],
                  ),
                ),
              ),
              if (hidden)
                const Positioned.fill(
                  child: ColoredBox(color: CoraFeaturedPostTokens.hiddenDim),
                ),
              // 신고로 숨겨져 본인에게만 보이는 게시물: 흐리게 덮고 가운데에 안내를 붙인다(설계 7장).
              if (post.underReview)
                Positioned.fill(
                  child: ColoredBox(
                    color: CoraFeaturedPostTokens.hiddenDim,
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: Text(
                          FeaturedPostsText.underReview,
                          textAlign: TextAlign.center,
                          style: CoraTextStyles.label.copyWith(
                            color: c.onPhoto,
                          ),
                        ),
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
}

/// 영상 게시물의 길이 표지 글(`릴스 0:30`). 길이를 모르면(옛 데이터) `릴스`만 보인다.
String _lengthLabel(FeaturedPost post) {
  final seconds = post.durationSec;
  return seconds == null
      ? FeaturedPostsText.reelLabel
      : FeaturedPostsText.reelBadge(seconds);
}

/// 번호 동그라미 28. 채워진 것은 라임, 빈 틀의 것은 `notifyTabSelected` 바탕이다.
class _NumberDot extends StatelessWidget {
  const _NumberDot({required this.number, required this.filled});

  final int number;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: filled ? c.accent : c.notifyTabSelected,
        shape: BoxShape.circle,
      ),
      child: SizedBox.square(
        dimension: 28,
        child: Center(
          child: Text(
            '$number',
            style: CoraTextStyles.label.copyWith(
              fontWeight: FontWeight.w700,
              color: filled ? c.onAccent : c.text,
            ),
          ),
        ),
      ),
    );
  }
}

/// 게시물이 없는 번호 칸: 점선 틀, 왼쪽 위 번호, 가운데 더하기.
class _EmptySlot extends StatelessWidget {
  const _EmptySlot({
    required this.number,
    required this.height,
    required this.highlighted,
  });

  final int number;
  final double height;
  final bool highlighted;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      height: height,
      child: CustomPaint(
        painter: _DashedBorderPainter(
          color: highlighted ? c.accent : c.line,
          fill: c.surface,
        ),
        child: Stack(
          children: [
            Positioned(
              left: 8,
              top: 8,
              child: _NumberDot(number: number, filled: false),
            ),
            Center(
              child: FeaturedPostIcon(
                FeaturedPostGlyph.plus,
                size: 26,
                color: c.textSecondary,
                strokeWidth: 2.2,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// CSS `border: 2px dashed`와 같은 점선 틀: 바탕을 채우고, 안쪽 1 안에서 점선을 둥근 모서리 18로 그린다. 점선의 마디는
/// Chrome이 두께 2에 그리는 길이 6, 틈 4다.
class _DashedBorderPainter extends CustomPainter {
  const _DashedBorderPainter({required this.color, required this.fill});

  final Color color;
  final Color fill;

  @override
  void paint(Canvas canvas, Size size) {
    final outer = RRect.fromRectAndRadius(
      Offset.zero & size,
      const Radius.circular(CoraRadius.lg),
    );
    canvas.drawRRect(outer, Paint()..color = fill);
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    final path = Path()..addRRect(outer.deflate(1));
    for (final PathMetric metric in path.computeMetrics()) {
      var distance = 0.0;
      while (distance < metric.length) {
        canvas.drawPath(metric.extractPath(distance, distance + 6), stroke);
        distance += 10;
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorderPainter old) =>
      old.color != color || old.fill != fill;
}

import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_hero_tag.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_swipe_tokens.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../domain/reel_item.dart';
import '../reels_text.dart';
import 'reels_pager.dart';

/// 릴스 칸 위의 글과 단추(B1). 왼쪽 아래에 크리에이터 사진·이름(누르면 프로필), 한 줄, 종류 줄이고, 오른쪽에
/// 세로로 소리 켜기/끄기(영상만)와 더보기, 맨 아래에 주 버튼 `제안하기`가 있다. 글자 아래 빈 곳을 누르는 손은
/// 칸의 멈춤/재생으로 간다.
///
/// [onOpenCreator]가 null이면(이미 그 크리에이터의 프로필에서 연 크게 보기) 이름은 누를 수 없고 사진의 `Hero`도
/// 없다. 소리 상태는 [ReelsPager]의 [ReelsPagerScope]에서 읽는다.
class ReelOverlay extends StatelessWidget {
  const ReelOverlay({
    super.key,
    required this.item,
    required this.onPropose,
    required this.onMore,
    this.onOpenCreator,
  });

  final ReelItem item;
  final VoidCallback onPropose;
  final VoidCallback onMore;
  final VoidCallback? onOpenCreator;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final scope = ReelsPagerScope.of(context);
    final caption = (item.caption ?? '').trim();
    final shadow = [CoraSwipeTokens.textShadow];
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.end,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            spacing: 12,
            children: [
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 8,
                  children: [
                    _CreatorRow(
                      creator: item.creator,
                      onTap: onOpenCreator,
                      shadow: shadow,
                    ),
                    if (caption.isNotEmpty)
                      Text(
                        caption,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: CoraTextStyles.body.copyWith(
                          color: c.onPhoto,
                          shadows: shadow,
                        ),
                      ),
                    Text(
                      ReelsTexts.infoLine(item),
                      style: CoraTextStyles.bodySmall.copyWith(
                        color: c.onPhotoSecondary,
                        shadows: shadow,
                      ),
                    ),
                  ],
                ),
              ),
              Column(
                mainAxisSize: MainAxisSize.min,
                spacing: 8,
                children: [
                  if (item.isVideo)
                    _SideButton(
                      label: scope.muted
                          ? ReelsTexts.soundOn
                          : ReelsTexts.soundOff,
                      onTap: scope.toggleMute,
                      icon: scope.muted ? _Glyph.soundOff : _Glyph.soundOn,
                    ),
                  _SideButton(
                    label: ReelsTexts.more,
                    onTap: onMore,
                    icon: _Glyph.more,
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 16),
          CoraPrimaryButton(
            label: ReelsTexts.propose,
            look: CoraPrimaryButtonLook.accent,
            onPressed: onPropose,
          ),
        ],
      ),
    );
  }
}

class _CreatorRow extends StatelessWidget {
  const _CreatorRow({
    required this.creator,
    required this.onTap,
    required this.shadow,
  });

  final ReelCreator creator;
  final VoidCallback? onTap;
  final List<Shadow> shadow;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    Widget photo = ClipOval(
      child: SizedBox.square(
        dimension: 36,
        child: CoraNetworkPhoto(
          url: creator.photoUrl,
          background: c.creatorPhotoPlaceholder,
        ),
      ),
    );
    // 누르면 B5로 가는 사진이 프로필의 사진으로 이어지도록 같은 태그를 쓴다.
    if (onTap != null) {
      photo = Hero(
        tag: CoraHeroTag.of('creator', creator.creatorId),
        child: photo,
      );
    }
    final row = Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 10,
      children: [
        ExcludeSemantics(child: photo),
        Flexible(
          child: Text(
            creator.displayName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: CoraTextStyles.bodyLarge.copyWith(
              fontWeight: FontWeight.w700,
              color: c.onPhoto,
              shadows: shadow,
            ),
          ),
        ),
      ],
    );
    if (onTap == null) return row;
    return Semantics(
      container: true,
      button: true,
      excludeSemantics: true,
      label: ReelsTexts.openCreator(creator.displayName),
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Align(
            alignment: Alignment.centerLeft,
            widthFactor: 1,
            child: row,
          ),
        ),
      ),
    );
  }
}

enum _Glyph { soundOn, soundOff, more }

class _SideButton extends StatelessWidget {
  const _SideButton({
    required this.label,
    required this.onTap,
    required this.icon,
  });

  final String label;
  final VoidCallback onTap;
  final _Glyph icon;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    excludeSemantics: true,
    label: label,
    onTap: onTap,
    child: CoraPressable(
      onTap: onTap,
      child: SizedBox.square(
        dimension: 44,
        child: Center(
          child: CustomPaint(
            size: const Size.square(28),
            painter: _GlyphPainter(icon, CoraSwipeTokens.actionIcon),
          ),
        ),
      ),
    ),
  );
}

/// 흰 선 아이콘(viewBox 24, 두께 2, 둥근 끝)에 사진 위에서 읽히도록 그림자를 깐다.
class _GlyphPainter extends CustomPainter {
  const _GlyphPainter(this.glyph, this.color);

  final _Glyph glyph;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    final path = switch (glyph) {
      _Glyph.soundOn =>
        _speaker()
          ..moveTo(15.5, 9)
          ..quadraticBezierTo(17.5, 12, 15.5, 15)
          ..moveTo(18.5, 6.5)
          ..quadraticBezierTo(22.5, 12, 18.5, 17.5),
      _Glyph.soundOff =>
        _speaker()
          ..moveTo(16, 9.5)
          ..lineTo(21, 14.5)
          ..moveTo(21, 9.5)
          ..lineTo(16, 14.5),
      _Glyph.more =>
        Path()
          ..addOval(Rect.fromCircle(center: const Offset(12, 5), radius: 1.6))
          ..addOval(Rect.fromCircle(center: const Offset(12, 12), radius: 1.6))
          ..addOval(Rect.fromCircle(center: const Offset(12, 19), radius: 1.6)),
    };
    final dots = glyph == _Glyph.more;
    canvas.drawShadow(path, CoraSwipeTokens.actionIconShadow, 4, true);
    canvas.drawPath(
      path,
      Paint()
        ..color = color
        ..style = dots ? PaintingStyle.fill : PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  /// 확성기 몸통 `M4 9h4l5-4v14l-5-4H4z`.
  static Path _speaker() => Path()
    ..moveTo(4, 9)
    ..lineTo(8, 9)
    ..lineTo(13, 5)
    ..lineTo(13, 19)
    ..lineTo(8, 15)
    ..lineTo(4, 15)
    ..close();

  @override
  bool shouldRepaint(_GlyphPainter old) =>
      old.glyph != glyph || old.color != color;
}

import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_hero_tag.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_swipe_tokens.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/theme/cora_world_cup_tokens.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../store_browse/presentation/widgets/photo_overlays.dart';
import '../../domain/discovery_card.dart';
import '../creator_discovery_text.dart';

/// 08 덱의 짝 카드(설계 6.3): 가게 둘을 위·아래 반쪽으로 한 화면에 보인다. 반쪽을 누르면 그 가게의 상세로
/// 간다([onOpenStore]). 겨루기가 아니라서 `VS`는 두지 않는다.
///
/// 월드컵 카드(`WorldCupCard`)를 고치지 않으려고 같은 토큰(모서리·그림자·어둡게 덮개)과 같은 위아래 배치로
/// 새로 만든 위젯이다(설계 Ruling 14). 부모가 정한 크기를 가득 채운다.
class StorePairCard extends StatelessWidget {
  const StorePairCard({
    super.key,
    required this.first,
    required this.second,
    required this.onOpenStore,
    this.bottomInset = 0,
  });

  final StoreCard first;
  final StoreCard second;
  final void Function(StoreCard card) onOpenStore;

  /// 카드 맨 아래를 덮는 것(덱의 아래 버튼 줄)의 높이. 아래 반쪽의 글자만 그만큼 위로 올려 버튼에 가리지
  /// 않게 한다. 사진과 어둡게 덮개는 그대로 카드 끝까지 간다.
  final double bottomInset;

  /// 두 반쪽 사이 간격.
  static const gap = 8.0;

  /// 사진 가운데 기준점. 월드컵 대결 카드와 같다(캔버스 `object-position: 50% 25%`).
  static const photoAlignment = Alignment(0, -0.5);

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: CreatorDiscoveryTexts.pairLabel,
      child: Column(
        spacing: gap,
        children: [
          Expanded(
            child: _Half(
              card: first,
              badge: CreatorDiscoveryTexts.pairBadge,
              onOpen: () => onOpenStore(first),
            ),
          ),
          Expanded(
            child: _Half(
              card: second,
              onOpen: () => onOpenStore(second),
              bottomInset: bottomInset,
            ),
          ),
        ],
      ),
    );
  }
}

/// 가게 하나의 반쪽. 반쪽 전체가 버튼이다. [badge]는 맨 위 반쪽에만 붙는 카드 표지다.
class _Half extends StatelessWidget {
  const _Half({
    required this.card,
    required this.onOpen,
    this.badge,
    this.bottomInset = 0,
  });

  final StoreCard card;
  final VoidCallback onOpen;
  final String? badge;
  final double bottomInset;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final reward = card.rewardLine;
    final sido = card.otherSido;

    final half = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(CoraRadius.xxl),
        boxShadow: CoraShadows.swipeCard,
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(CoraRadius.xxl),
        child: Stack(
          fit: StackFit.expand,
          children: [
            Hero(
              tag: CoraHeroTag.of('store', card.store.id),
              child: CoraNetworkPhoto(
                url: card.photoUrl,
                alignment: StorePairCard.photoAlignment,
                background: c.photoPlaceholder,
              ),
            ),
            // 글자가 읽히도록 아래쪽을 어둡게 눕힌다(월드컵 토큰).
            const Align(
              alignment: Alignment.bottomCenter,
              child: FractionallySizedBox(
                heightFactor: 0.7,
                widthFactor: 1,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: CoraWorldCupTokens.scrim,
                      stops: CoraWorldCupTokens.scrimStops,
                    ),
                  ),
                ),
              ),
            ),
            // 맨 위 반쪽은 위쪽도 어둡게 눕혀 표지 글자가 밝은 사진에서도 읽히게 한다(08 카드와 같은 토큰).
            if (badge != null)
              const Align(
                alignment: Alignment.topCenter,
                child: SizedBox(
                  height: CoraSwipeTokens.topScrimHeight,
                  width: double.infinity,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: CoraSwipeTokens.topScrim,
                      ),
                    ),
                  ),
                ),
              ),
            // 위 줄: 카드 표지(맨 위 반쪽만, 08처럼 글자만)와 오른쪽의 다른 시·도 표지. 글자가 커져도
            // 겹치지 않게 한 줄에 두고 표지 글자를 줄인다.
            if (badge != null || sido != null)
              Positioned(
                left: 16,
                right: 14,
                top: 14,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 8,
                  children: [
                    Expanded(
                      child: badge == null
                          ? const SizedBox.shrink()
                          : ExcludeSemantics(
                              child: Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: Text(
                                  badge!,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: CoraTextStyles.caption.copyWith(
                                    color: c.onPhoto,
                                  ),
                                ),
                              ),
                            ),
                    ),
                    if (sido != null)
                      // 글자가 커져도 칩은 한 줄이다. 두 줄로 접히면 키가 커져 옆의 표지를 밀어내므로, 모자라면
                      // 칩 안에서 말줄임한다(08 카드의 칩과 같은 한 줄 모양).
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 160),
                        child: DefaultTextStyle.merge(
                          maxLines: 1,
                          softWrap: false,
                          overflow: TextOverflow.ellipsis,
                          child: PhotoChip(sido),
                        ),
                      ),
                  ],
                ),
              ),
            Positioned(
              left: 18,
              right: 18,
              bottom: 16 + bottomInset,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                spacing: 4,
                children: [
                  Text(
                    card.store.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: CoraTextStyles.display.copyWith(
                      fontSize: 22,
                      letterSpacing: -0.6,
                      height: 1.2,
                      color: c.onPhoto,
                      shadows: [CoraSwipeTokens.textShadow],
                    ),
                  ),
                  if (reward != null && reward.isNotEmpty)
                    Text(
                      reward,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: CoraTextStyles.display.copyWith(
                        fontSize: 15,
                        letterSpacing: 0,
                        height: CoraTextStyles.label.height,
                        color: c.accent,
                        shadows: [CoraSwipeTokens.textShadow],
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );

    return Semantics(
      key: ValueKey('store-pair-half-${card.store.id}'),
      container: true,
      button: true,
      label: CreatorDiscoveryTexts.pairHalfLabel(card),
      hint: CreatorDiscoveryTexts.pairHalfHint,
      onTap: onOpen,
      child: ExcludeSemantics(
        child: CoraPressable(onTap: onOpen, child: half),
      ),
    );
  }
}

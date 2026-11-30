import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_bid_tokens.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_swipe_tokens.dart';
import '../../../../core/ui/canvas_text.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../store_browse/presentation/widgets/photo_overlays.dart'
    show PhotoChip;
import '../../domain/bid_candidate.dart';
import '../../domain/bid_text.dart';

/// 빠른 입찰(B4) 카드 한 장(캔버스 NBidding의 사진 상자와 그 아래 숫자 두 칸). 덱이 이 카드째로 넘기므로 숫자가
/// 늘 그 사진의 크리에이터 것이다.
///
/// 바탕을 화면 바탕으로 칠한다. 뒤 카드(96%)가 사진과 숫자 칸 사이 12 틈으로 비치지 않게 하려는 것이다.
class BidCard extends StatelessWidget {
  const BidCard({super.key, required this.candidate, required this.amount});

  final BidCandidate candidate;

  /// 고른 입찰 금액(원). 입찰가 원과 `조회 1회당`이 따른다.
  final int amount;

  static const priceLabel = '입찰가';
  static const viewsLabel = '예상 조회수';
  static const perViewLabel = '조회 1회당';

  /// 숫자 두 칸의 높이(위아래 10, 이름 12, 틈 2, 값 15). 덱 높이를 사진 330 + 12 + 이 값으로 잡는다.
  static double statsHeight(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    return 10 + scaler.scale(12) * 1.448 + 2 + scaler.scale(15) * 1.448 + 10;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final meta = cardMeta(candidate);
    final perView = perViewHint(amount, candidate.expectedViews);
    return Semantics(
      container: true,
      label: '${candidate.displayName}, $meta',
      child: ColoredBox(
        color: c.background,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: _Photo(candidate: candidate, amount: amount),
            ),
            const SizedBox(height: 12),
            // 캔버스 dl은 두 칸 격자(align-items: stretch)라 한 칸이 두 줄이 되면 다른 칸도 같은 높이다.
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: _Stat(
                      label: viewsLabel,
                      value: expectedViewsRange(candidate.expectedViews),
                    ),
                  ),
                  const SizedBox(width: 8),
                  // 예상 조회수가 없으면 1회당 칸을 숨기고 자리는 비워 둔다(격자의 둘째 칸).
                  Expanded(
                    child: perView == null
                        ? const SizedBox.shrink()
                        : _Stat(label: perViewLabel, value: perView),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Photo extends StatelessWidget {
  const _Photo({required this.candidate, required this.amount});

  final BidCandidate candidate;
  final int amount;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final sido = candidate.otherSido;
    return ClipRRect(
      borderRadius: BorderRadius.circular(CoraRadius.field),
      child: Stack(
        fit: StackFit.expand,
        children: [
          ExcludeSemantics(
            child: CoraNetworkPhoto(
              url: candidate.coverUrl,
              alignment: CoraBidTokens.photoAlignment,
              background: CoraBidTokens.photoBackdrop,
            ),
          ),
          const Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: CoraBidTokens.photoScrimHeight,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: CoraSwipeTokens.detailPhotoScrim,
                ),
              ),
            ),
          ),
          Positioned(
            right: CoraBidTokens.badgeInset,
            top: CoraBidTokens.badgeInset,
            child: _PriceBadge(amount: amount),
          ),
          // 크리에이터의 시·도가 광고주와 다르면 그 시·도(CM 4장). 입찰가 원이 오른쪽 위라 왼쪽 위에 둔다.
          if (sido != null)
            Positioned(
              left: CoraBidTokens.badgeInset,
              top: CoraBidTokens.badgeInset,
              child: PhotoChip(sido),
            ),
          Positioned(
            left: 16,
            right: 16,
            bottom: 14,
            child: ExcludeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    candidate.displayName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: canvasText(
                      20,
                      FontWeight.w900,
                      c.onPhoto,
                      spacingEm: -0.04,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    cardMeta(candidate),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: canvasText(13, FontWeight.w400, c.onPhotoSecondary),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 입찰가 원: 지름 86, 라임 90%에 뒤를 6 흐리게. 금액 20/900, `입찰가` 11/500.
class _PriceBadge extends StatelessWidget {
  const _PriceBadge({required this.amount});

  final int amount;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final ink = dark
        ? CoraBidTokens.badgeTextDark
        : CoraBidTokens.badgeTextLight;
    return Semantics(
      label: '${BidCard.priceLabel} ${bidShort(amount)}',
      child: ExcludeSemantics(
        child: ClipOval(
          child: BackdropFilter(
            filter: ImageFilter.blur(
              sigmaX: CoraBidTokens.badgeBlur,
              sigmaY: CoraBidTokens.badgeBlur,
            ),
            child: SizedBox.square(
              dimension: CoraBidTokens.badgeSize,
              child: DecoratedBox(
                decoration: const BoxDecoration(
                  color: CoraBidTokens.badgeFill,
                  shape: BoxShape.circle,
                ),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        bidShort(amount),
                        style: canvasText(
                          20,
                          FontWeight.w900,
                          ink,
                          spacingEm: -0.04,
                        ),
                      ),
                      Text(
                        BidCard.priceLabel,
                        style: canvasText(11, FontWeight.w500, ink),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 숫자 칸: 모서리 16, `surface` 바탕, 안쪽 10/12. 이름 12 보조색, 2 아래 값 15/500.
class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return MergeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(CoraRadius.md),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: canvasText(12, FontWeight.w400, c.textSecondary),
              ),
              const SizedBox(height: 2),
              Text(value, style: canvasText(15, FontWeight.w500, c.text)),
            ],
          ),
        ),
      ),
    );
  }
}

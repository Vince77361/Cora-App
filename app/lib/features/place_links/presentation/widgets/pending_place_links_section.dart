import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../viewmodels/pending_place_links_view_model.dart';
import 'place_link_confirm_card.dart';
import '../../../../core/ui/cora_toast.dart';

/// 게시글 목록 화면의 맨 위에 놓는 대기 카드 묶음(설계 7.1). 답하지 않은 카드가 없으면 아무것도 그리지
/// 않는다. 있으면 최신 3개만 보인다. 한 장에 답하면 그 카드가 빠지고 가려져 있던 다음 카드가 올라온다.
///
/// 읽지 못해도 화면을 막지 않는다. 확인 카드는 없어도 되는 안내라 오류를 보이지 않고 감춘다.
class PendingPlaceLinksSection extends ConsumerWidget {
  const PendingPlaceLinksSection({super.key});

  /// 한 번에 보이는 카드 수.
  static const visibleCount = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cards = ref.watch(pendingPlaceLinksViewModelProvider).value;
    if (cards == null || cards.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          for (final card in cards.take(visibleCount))
            PlaceLinkConfirmCard(
              key: ValueKey('placeLink.${card.id}'),
              card: card,
              onAnswer: (yes) async {
                final message = await ref
                    .read(pendingPlaceLinksViewModelProvider.notifier)
                    .answer(card.id, yes);
                if (message != null && context.mounted) {
                  showCoraToast(context, message);
                }
              },
            ),
        ],
      ),
    );
  }
}

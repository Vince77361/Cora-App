import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../offers/presentation/pages/send_offer_page.dart';
import '../../domain/reel_item.dart';
import '../reels_text.dart';
import '../viewmodels/reels_feed_view_model.dart';
import '../widgets/reel_overlay.dart';
import '../widgets/reel_report_flow.dart';
import '../widgets/reels_pager.dart';

/// 찾기의 `릴스` 쪽(B1). 화면 가득 한 칸씩 세로로 넘겨 본다. 이 위젯이 화면에서 빠지면(`카드`로 돌아가거나 찾기를
/// 나가면) 재생기가 모두 해제된다. 이름은 B5로, `제안하기`는 오퍼 작성으로 이어진다.
class ReelsFeedView extends ConsumerWidget {
  const ReelsFeedView({super.key});

  void _openCreator(BuildContext context, ReelItem item) => context.push(
    AppRoutes.storeCreator(item.creator.creatorId),
    extra: AppRoutes.stacked,
  );

  void _propose(BuildContext context, ReelItem item) => context.push(
    AppRoutes.storeOfferNew(item.creator.creatorId),
    extra: SendOfferArgs.forCreator(
      userId: item.creator.creatorId,
      displayName: item.creator.displayName,
      photoUrl: item.creator.photoUrl,
    ),
  );

  Future<void> _more(BuildContext context, WidgetRef ref, ReelItem item) async {
    final remove = await reportFromMore(context, postId: item.postId);
    // 신고한 칸은 피드에서 바로 뺀다.
    if (remove) {
      ref.read(reelsFeedViewModelProvider.notifier).remove(item.postId);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(reelsFeedViewModelProvider);
    final vm = ref.read(reelsFeedViewModelProvider.notifier);
    final state = async.value;
    if (state == null) {
      return async.hasError
          ? Align(
              alignment: Alignment.topCenter,
              child: CoraStateView.loadFailed(
                title: ReelsTexts.loadFailed,
                onRetry: vm.reload,
              ),
            )
          : const CoraStateView.loading();
    }
    if (state.items.isEmpty) {
      return const CoraStateView.empty(
        title: ReelsTexts.emptyTitle,
        description: ReelsTexts.emptyBody,
      );
    }
    return ReelsPager(
      items: state.items,
      onViewed: vm.onViewed,
      onNearEnd: vm.loadMore,
      overlayBuilder: (context, item) => ReelOverlay(
        item: item,
        onOpenCreator: () => _openCreator(context, item),
        onPropose: () => _propose(context, item),
        onMore: () => _more(context, ref, item),
      ),
    );
  }
}

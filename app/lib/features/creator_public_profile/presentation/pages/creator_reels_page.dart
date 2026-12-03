import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_swipe_tokens.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../reels/domain/reel_item.dart';
import '../../../reels/presentation/reels_text.dart';
import '../../../reels/presentation/widgets/reel_overlay.dart';
import '../../../reels/presentation/widgets/reel_report_flow.dart';
import '../../../reels/presentation/widgets/reels_pager.dart';
import '../../domain/creator_public_profile.dart';
import '../creator_public_profile_text.dart';
import '../profile_actions.dart';
import '../viewmodels/creator_public_profile_view_model.dart';

/// 크리에이터의 대표 게시물 크게 보기(B5, `/store/creators/:id/reels?index=`). 프로필에서 누른 게시물부터 그
/// 크리에이터의 게시물만 세로로 넘겨 본다. 칸 위의 `제안하기`는 프로필의 단추와 같고 `더보기`의 `신고하기`로
/// 게시물을 신고할 수 있다. 이름은 이미 그 프로필이라 누를 수 없다. 프로필 읽기는 아래 프로필 화면이 이미 한
/// 것을 그대로 쓴다.
class CreatorReelsPage extends ConsumerWidget {
  const CreatorReelsPage({
    super.key,
    required this.creatorId,
    this.initialIndex = 0,
  });

  final String creatorId;
  final int initialIndex;

  void _close(BuildContext context) {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.storeCreator(creatorId));
    }
  }

  static List<ReelItem> _items(CreatorPublicProfile profile) => [
    for (final post in profile.posts)
      ReelItem(
        postId: post.id,
        kind: post.isVideo ? ReelKind.video : ReelKind.photo,
        videoUrl: post.videoUrl,
        posterUrl: post.photoUrl ?? '',
        durationSec: post.durationSec,
        caption: post.caption,
        creator: ReelCreator(
          creatorId: profile.creatorId,
          displayName: profile.displayName,
          photoUrl: profile.photoUrl,
          followers: profile.followers,
        ),
      ),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final provider = creatorPublicProfileViewModelProvider(creatorId);
    final async = ref.watch(provider);
    final profile = async.value?.profile;
    final items = profile == null ? const <ReelItem>[] : _items(profile);

    final Widget body;
    if (profile == null) {
      // 주소로 바로 들어와 프로필을 아직 못 읽었거나 볼 수 없는 크리에이터다.
      body = async.hasError || async.value != null
          ? const CoraStateView.empty(title: CreatorPublicProfileText.notFound)
          : const CoraStateView.loading();
    } else if (items.isEmpty) {
      // 신고로 마지막 게시물까지 빠졌다. 크게 볼 것이 없으니 닫는다.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) _close(context);
      });
      body = const SizedBox.shrink();
    } else {
      body = SafeArea(
        top: false,
        child: ReelsPager(
          items: items,
          initialIndex: initialIndex.clamp(0, items.length - 1),
          // 프로필에서 본 것은 릴스 피드의 본 기록으로 세지 않는다.
          onViewed: (_) {},
          overlayBuilder: (context, item) => ReelOverlay(
            item: item,
            onPropose: () => openOfferFor(context, profile),
            onMore: () async {
              final remove = await reportFromMore(context, postId: item.postId);
              if (remove) ref.read(provider.notifier).removePost(item.postId);
            },
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: c.scrim,
      body: Stack(
        fit: StackFit.expand,
        children: [
          body,
          Positioned(
            top: MediaQuery.paddingOf(context).top + 4,
            left: 8,
            child: _CloseButton(onTap: () => _close(context)),
          ),
        ],
      ),
    );
  }
}

class _CloseButton extends StatelessWidget {
  const _CloseButton({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    excludeSemantics: true,
    label: ReelsTexts.close,
    onTap: onTap,
    child: CoraPressable(
      onTap: onTap,
      child: SizedBox.square(
        dimension: 44,
        child: Center(
          child: CustomPaint(
            size: const Size.square(24),
            painter: _ClosePainter(CoraSwipeTokens.actionIcon),
          ),
        ),
      ),
    ),
  );
}

/// 흰 ✕(viewBox 24, 두께 2, 둥근 끝)에 사진 위에서 읽히도록 그림자를 깐다.
class _ClosePainter extends CustomPainter {
  const _ClosePainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    final path = Path()
      ..moveTo(5, 5)
      ..lineTo(19, 19)
      ..moveTo(19, 5)
      ..lineTo(5, 19);
    canvas.drawShadow(path, CoraSwipeTokens.actionIconShadow, 4, true);
    canvas.drawPath(
      path,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round,
    );
  }

  @override
  bool shouldRepaint(_ClosePainter old) => old.color != color;
}

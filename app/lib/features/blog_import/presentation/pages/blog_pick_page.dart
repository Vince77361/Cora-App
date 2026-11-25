import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_featured_post_tokens.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/time/kst.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../discovery/presentation/widgets/discovery_toast.dart';
import '../../../featured_posts/presentation/featured_posts_text.dart';
import '../../../featured_posts/presentation/widgets/featured_post_close_header.dart';
import '../../domain/blog_post_candidate.dart';
import '../../domain/naver_image_hosts.dart';
import '../blog_import_text.dart';
import '../viewmodels/blog_pick_view_model.dart';

/// 블로그에서 가져오기(설계 5-2.8, 캔버스 밖이라 토큰과 공용 위젯으로 그린다). 본인 확인된 블로그의 최근 글을 글
/// 단위로 묶어 사진을 세 칸 격자로 보이고, 고른 차례대로 번호가 붙는다(인스타 고르기와 같은 모양). 권리 체크 뒤
/// `대표 게시물에 추가`를 누르면 서버가 고른 사진만 복사해 초안을 돌려주고, 그 결과([BlogPhotoImport])로 닫힌다
/// (저장은 대표 게시물 화면의 `저장하기`).
class BlogPickPage extends ConsumerStatefulWidget {
  const BlogPickPage({super.key, required this.slots});

  /// 고를 수 있는 남은 칸(대표 게시물 화면이 넘긴 값, 교체면 1).
  final int slots;

  @override
  ConsumerState<BlogPickPage> createState() => _BlogPickPageState();
}

class _BlogPickPageState extends ConsumerState<BlogPickPage> {
  /// 한도를 넘게 눌렀을 때 3초 뜨는 안내. 새로 누를 때마다 [_toastTick]이 올라 3초를 다시 센다.
  String? _toast;
  int _toastTick = 0;

  void _close() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.creatorFeaturedPosts);
    }
  }

  void _tap(BlogPostCandidate post, String imageUrl, int limit) {
    final result = ref
        .read(blogPickViewModelProvider(widget.slots).notifier)
        .toggle(post, imageUrl);
    if (result == BlogPickToggle.limitReached) {
      setState(() {
        _toast = FeaturedPostsText.pickLimit(limit);
        _toastTick++;
      });
    } else if (_toast != null) {
      setState(() => _toast = null);
    }
  }

  Future<void> _add() async {
    final result = await ref
        .read(blogPickViewModelProvider(widget.slots).notifier)
        .importPicked();
    if (result != null && mounted) context.pop(result);
  }

  @override
  Widget build(BuildContext context) {
    final provider = blogPickViewModelProvider(widget.slots);
    final async = ref.watch(provider);
    void retry() => ref.invalidate(provider);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FeaturedPostCloseHeader(
              title: BlogImportText.pickTitle,
              onClose: _close,
            ),
            Expanded(
              child: switch (async) {
                AsyncData(:final value) when value.posts.isEmpty =>
                  CoraStateView.empty(
                    title: BlogImportText.emptyPosts,
                    actionLabel: CoraStateView.retryLabel,
                    onAction: retry,
                  ),
                AsyncData(:final value) => Stack(
                  children: [
                    _Content(
                      state: value,
                      onTap: (post, url) => _tap(post, url, value.limit),
                      onRights: ref.read(provider.notifier).setRightsConfirmed,
                      onAdd: _add,
                    ),
                    if (_toast != null)
                      Positioned(
                        left: 10,
                        right: 10,
                        top: 12,
                        child: DiscoveryToastBanner(
                          key: ValueKey(_toastTick),
                          message: _toast!,
                          onDismiss: () {
                            if (mounted) setState(() => _toast = null);
                          },
                        ),
                      ),
                  ],
                ),
                // 5-2.5 문구가 제목이다. 서버 문구가 곧 이유라서 F8 기본 설명(연결이 불안정해요)은 붙이지 않는다.
                AsyncError(:final error) => CoraStateView.loadFailed(
                  title: BlogPickViewModel.errorText(error),
                  description: null,
                  onRetry: retry,
                ),
                _ => const CoraStateView.loading(),
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _Content extends StatelessWidget {
  const _Content({
    required this.state,
    required this.onTap,
    required this.onRights,
    required this.onAdd,
  });

  final BlogPickState state;
  final void Function(BlogPostCandidate post, String imageUrl) onTap;
  final ValueChanged<bool> onRights;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 6, 20, 4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 8,
                    children: [
                      Text(
                        BlogImportText.pickIntro,
                        style: CoraTextStyles.bodySmall.copyWith(
                          height: 1.6,
                          color: c.textSecondary,
                        ),
                      ),
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          FeaturedPostsText.pickCounter(
                            state.picked.length,
                            state.limit,
                          ),
                          style: CoraTextStyles.buttonMedium.copyWith(
                            color: c.text,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              for (final post in state.posts) ...[
                SliverToBoxAdapter(child: _PostHeader(post: post)),
                if (post.imageUrls.isEmpty)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 4),
                      child: Text(
                        BlogImportText.noPhotos,
                        style: CoraTextStyles.meta.copyWith(
                          color: c.textSecondary,
                        ),
                      ),
                    ),
                  )
                else
                  SliverPadding(
                    padding: const EdgeInsets.symmetric(horizontal: 2),
                    sliver: SliverGrid.builder(
                      itemCount: post.imageUrls.length,
                      gridDelegate:
                          const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 3,
                            mainAxisSpacing: 2,
                            crossAxisSpacing: 2,
                          ),
                      itemBuilder: (context, i) {
                        final url = post.imageUrls[i];
                        return _PhotoCell(
                          post: post,
                          url: url,
                          position: i + 1,
                          order: state.orderOf(post.link, url),
                          onTap: () => onTap(post, url),
                        );
                      },
                    ),
                  ),
              ],
              const SliverToBoxAdapter(child: SizedBox(height: 16)),
            ],
          ),
        ),
        DecoratedBox(
          decoration: BoxDecoration(
            color: c.background,
            borderRadius: const BorderRadius.vertical(
              top: Radius.circular(CoraRadius.xxl),
            ),
            boxShadow: CoraShadows.sheet,
          ),
          child: Padding(
            padding: EdgeInsets.fromLTRB(16, 10, 16, bottom),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _RightsCheck(
                  checked: state.rightsConfirmed,
                  onTap: state.busy
                      ? null
                      : () => onRights(!state.rightsConfirmed),
                ),
                const SizedBox(height: 8),
                if (state.error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(
                        state.error!,
                        textAlign: TextAlign.center,
                        style: CoraTextStyles.meta.copyWith(color: c.text),
                      ),
                    ),
                  ),
                CoraPrimaryButton(
                  label: state.busy
                      ? BlogImportText.importing
                      : FeaturedPostsText.pickAdd,
                  look: CoraPrimaryButtonLook.accent,
                  onPressed: state.canAdd ? onAdd : null,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// 글 머리: 제목(두 줄에서 말줄임)과 발행일(한국 날짜 `yyyy.MM.dd`).
class _PostHeader extends StatelessWidget {
  const _PostHeader({required this.post});

  final BlogPostCandidate post;

  static String _date(DateTime at) {
    final kst = toKst(at);
    String two(int n) => n.toString().padLeft(2, '0');
    return '${kst.year}.${two(kst.month)}.${two(kst.day)}';
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final at = post.publishedAt;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 10),
      child: Semantics(
        header: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 2,
          children: [
            Text(
              post.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: CoraTextStyles.buttonMedium.copyWith(color: c.text),
            ),
            if (at != null)
              Text(
                _date(at),
                style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
              ),
          ],
        ),
      ),
    );
  }
}

/// 사진 한 칸(정사각). 허용 호스트의 https 미리 보기만 네트워크로 열고, 아니면 고를 수 없는 회색 칸이다. 제목이 빈
/// 글의 사진은 흐리게 덮고 `가져올 수 없어요` 표지(인스타 고르기의 고를 수 없는 칸과 같은 모양). 고를 수 있는 칸은
/// 오른쪽 위 번호 동그라미 24(고르면 라임에 번호, 아니면 빈 동그라미 — 인스타 고르기와 같은 토큰).
class _PhotoCell extends StatelessWidget {
  const _PhotoCell({
    required this.post,
    required this.url,
    required this.position,
    required this.order,
    required this.onTap,
  });

  final BlogPostCandidate post;
  final String url;

  /// 글 안에서 몇 번째 사진인지(1부터).
  final int position;

  /// 고른 차례(1부터). 안 골랐으면 null.
  final int? order;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final hostAllowed = isAllowedNaverImageUrl(url);
    final blocked = !hostAllowed || !post.hasCaption;
    final picked = order != null;
    final label = BlogImportText.photoLabel(
      post.title.trim(),
      position,
      order: order,
    );

    final Widget body;
    if (!hostAllowed) {
      body = ColoredBox(
        color: c.surface,
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(6),
            child: Text(
              BlogImportText.previewUnavailable,
              textAlign: TextAlign.center,
              style: CoraTextStyles.caption.copyWith(color: c.textSecondary),
            ),
          ),
        ),
      );
    } else {
      body = Stack(
        fit: StackFit.expand,
        children: [
          CoraNetworkPhoto(url: url, background: c.avatarPlaceholder),
          if (blocked) ...[
            const ColoredBox(color: CoraFeaturedPostTokens.importedDim),
            Positioned(
              right: 8,
              top: 8,
              left: 8,
              child: Align(
                alignment: Alignment.topRight,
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
                      FeaturedPostsText.notImportable,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: CoraTextStyles.caption.copyWith(
                        fontSize: 11,
                        color: c.onPhotoChip,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ] else
            Positioned(right: 8, top: 8, child: _OrderCircle(order: order)),
        ],
      );
    }

    return Semantics(
      container: true,
      button: true,
      selected: picked,
      enabled: !blocked,
      label: blocked
          ? '$label, ${hostAllowed ? FeaturedPostsText.notImportable : BlogImportText.previewUnavailable}'
          : label,
      onTap: blocked ? null : onTap,
      child: ExcludeSemantics(
        child: CoraPressable(onTap: blocked ? null : onTap, child: body),
      ),
    );
  }
}

/// 고른 차례 동그라미(인스타 고르기 `_PickCell`과 같은 모양·토큰).
class _OrderCircle extends StatelessWidget {
  const _OrderCircle({required this.order});

  final int? order;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final n = order;
    if (n == null) {
      return const DecoratedBox(
        decoration: BoxDecoration(
          color: CoraFeaturedPostTokens.pickIdleFill,
          shape: BoxShape.circle,
          border: Border.fromBorderSide(
            BorderSide(color: CoraFeaturedPostTokens.pickRing, width: 2),
          ),
        ),
        child: SizedBox.square(dimension: 24),
      );
    }
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.accent,
        shape: BoxShape.circle,
        boxShadow: const [
          BoxShadow(color: CoraFeaturedPostTokens.pickRing, spreadRadius: 2),
        ],
      ),
      child: SizedBox.square(
        dimension: 24,
        child: Center(
          child: Text(
            '$n',
            style: CoraTextStyles.caption.copyWith(
              fontWeight: FontWeight.w700,
              color: c.onAccent,
            ),
          ),
        ),
      ),
    );
  }
}

/// 권리 체크 한 줄(설계 5-2.3). 끄면 `대표 게시물에 추가`가 꺼진다. 누르는 자리는 높이 44 이상.
class _RightsCheck extends StatelessWidget {
  const _RightsCheck({required this.checked, required this.onTap});

  final bool checked;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      checked: checked,
      enabled: onTap != null,
      label: BlogImportText.rightsCheck,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Row(
                spacing: 10,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: checked ? c.accent : c.line,
                      shape: BoxShape.circle,
                    ),
                    child: SizedBox.square(
                      dimension: 22,
                      child: Center(
                        child: checked
                            ? CustomPaint(
                                size: const Size.square(12),
                                painter: _CheckPainter(c.onAccent),
                              )
                            : null,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Text(
                      BlogImportText.rightsCheck,
                      style: CoraTextStyles.bodySmall.copyWith(color: c.text),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 체크 표시(24칸, 선 3.4, 둥근 끝 — 지나치기 이유 시트의 체크와 같은 그림).
class _CheckPainter extends CustomPainter {
  const _CheckPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    canvas.drawPath(
      Path()
        ..moveTo(5, 12)
        ..lineTo(10, 17)
        ..lineTo(19, 7),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3.4
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_CheckPainter old) => old.color != color;
}

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_featured_post_tokens.dart';
import '../../../core/theme/cora_shadows.dart';
import '../../../core/theme/cora_shapes.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_primary_button.dart';
import '../../blog_import/presentation/blog_import_text.dart';
import '../../discovery/presentation/widgets/discovery_toast.dart';
import '../../featured_posts/domain/featured_post.dart';
import '../../featured_posts/presentation/featured_posts_text.dart';
import '../../featured_posts/presentation/widgets/featured_post_close_header.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';

/// 블로그에서 가져오기 · 크리에이터 (시연 전용 화면, 캔버스 파일 없음).
///
/// 11/23 회의 (나) 설계 5-2.8의 화면이다. 실제 앱 `BlogPickPage`의 구성(안내와 `{n} / {남은 칸}개 고름` → 글마다 제목·
/// 날짜와 사진 3열 격자, 고른 차례 동그라미 → 아래 권리 체크와 `대표 게시물에 추가`)과 문구를 그대로 옮겼다. 닫기는
/// 실제 앱 위젯 `FeaturedPostCloseHeader`(왼쪽 X)다.
///
/// 시연 사진은 앱 자산이라 미리 보기는 모두 고를 수 있다. 고를 수 있는 수는 대표 게시물의 남은 칸([demoBlogSlots]):
/// 처음 시연 값은 두 개라 한 장을 고를 수 있고, 더 누르면 실제 앱과 같은 한도 안내가 뜬다.
class BlogPickPage extends StatefulWidget {
  const BlogPickPage({super.key});

  @override
  State<BlogPickPage> createState() => _BlogPickPageState();
}

class _BlogPickPageState extends State<BlogPickPage> {
  late final int _limit = demoBlogSlots();

  /// 고른 사진(글 번호, 사진 번호). 차례가 곧 대표 게시물의 차례다.
  final List<(int, int)> _picked = [];
  bool _rights = false;

  /// 한도를 넘게 눌렀을 때 3초 뜨는 안내. 새로 누를 때마다 [_toastTick]이 올라 3초를 다시 센다.
  String? _toast;
  int _toastTick = 0;

  void _tap(int post, int photo) {
    final key = (post, photo);
    setState(() {
      if (_picked.remove(key)) {
        _toast = null;
      } else if (_picked.length >= _limit) {
        _toast = FeaturedPostsText.pickLimit(_limit);
        _toastTick++;
      } else {
        _picked.add(key);
        _toast = null;
      }
    });
  }

  void _add() {
    demoAddBlogPosts([
      for (final (post, photo) in _picked)
        DemoPost(
          asset: demoBlogPosts[post].photos[photo].$1,
          source: FeaturedPostSource.naverBlog,
          // 실제 앱처럼 글 제목을 한 줄 설명 초안으로 쓴다.
          caption: demoBlogPosts[post].title,
        ),
    ]);
    demoBack(context, fallback: 'NFeaturedPosts.dc.html');
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final canAdd = _picked.isNotEmpty && _rights;
    return DemoFrame(
      background: c.background,
      children: [
        Positioned.fill(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // 실제 앱과 같은 닫기 머리(왼쪽 X, 인스타 고르기와 같은 모양, 설계 5-2.8 Ruling).
              FeaturedPostCloseHeader(
                title: BlogImportText.pickTitle,
                onClose: () =>
                    demoBack(context, fallback: 'NFeaturedPosts.dc.html'),
              ),
              Expanded(
                child: Stack(
                  children: [
                    Positioned.fill(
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
                                        _picked.length,
                                        _limit,
                                      ),
                                      style: CoraTextStyles.buttonMedium
                                          .copyWith(color: c.text),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          for (final (p, post) in demoBlogPosts.indexed) ...[
                            SliverToBoxAdapter(child: _PostHeader(post: post)),
                            if (post.photos.isEmpty)
                              SliverToBoxAdapter(
                                child: Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    20,
                                    0,
                                    20,
                                    4,
                                  ),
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
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 2,
                                ),
                                sliver: SliverGrid.builder(
                                  itemCount: post.photos.length,
                                  gridDelegate:
                                      const SliverGridDelegateWithFixedCrossAxisCount(
                                        crossAxisCount: 3,
                                        mainAxisSpacing: 2,
                                        crossAxisSpacing: 2,
                                      ),
                                  itemBuilder: (context, i) {
                                    final at = _picked.indexOf((p, i));
                                    return _PhotoCell(
                                      key: ValueKey('demo-blog-photo-$p-$i'),
                                      post: post,
                                      index: i,
                                      order: at < 0 ? null : at + 1,
                                      onTap: () => _tap(p, i),
                                    );
                                  },
                                ),
                              ),
                          ],
                          const SliverToBoxAdapter(child: SizedBox(height: 16)),
                        ],
                      ),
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
                        checked: _rights,
                        onTap: () => setState(() => _rights = !_rights),
                      ),
                      const SizedBox(height: 8),
                      CoraPrimaryButton(
                        label: FeaturedPostsText.pickAdd,
                        look: CoraPrimaryButtonLook.accent,
                        onPressed: canAdd ? _add : null,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// 글 머리: 제목(두 줄에서 말줄임)과 발행일(실제 앱 `_PostHeader`와 같은 모양).
class _PostHeader extends StatelessWidget {
  const _PostHeader({required this.post});

  final DemoBlogPost post;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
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
            Text(
              post.date,
              style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}

/// 사진 한 칸(정사각). 오른쪽 위 고른 차례 동그라미 24(실제 앱 `_PhotoCell`·`_OrderCircle`과 같은 토큰).
class _PhotoCell extends StatelessWidget {
  const _PhotoCell({
    super.key,
    required this.post,
    required this.index,
    required this.order,
    required this.onTap,
  });

  final DemoBlogPost post;
  final int index;

  /// 고른 차례(1부터). 안 골랐으면 null.
  final int? order;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (asset, x, y) = post.photos[index];
    final n = order;
    final Widget circle = n == null
        ? const DecoratedBox(
            decoration: BoxDecoration(
              color: CoraFeaturedPostTokens.pickIdleFill,
              shape: BoxShape.circle,
              border: Border.fromBorderSide(
                BorderSide(color: CoraFeaturedPostTokens.pickRing, width: 2),
              ),
            ),
            child: SizedBox.square(dimension: 24),
          )
        : DecoratedBox(
            decoration: BoxDecoration(
              color: c.accent,
              shape: BoxShape.circle,
              boxShadow: const [
                BoxShadow(
                  color: CoraFeaturedPostTokens.pickRing,
                  spreadRadius: 2,
                ),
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
    return Semantics(
      container: true,
      button: true,
      selected: n != null,
      label: BlogImportText.photoLabel(post.title, index + 1, order: n),
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(
                color: c.avatarPlaceholder,
                child: DemoPhoto(asset, x: x, y: y),
              ),
              Positioned(right: 8, top: 8, child: circle),
            ],
          ),
        ),
      ),
    );
  }
}

/// 권리 체크 한 줄(실제 앱 `_RightsCheck`와 같은 모양·문구). 끄면 `대표 게시물에 추가`가 꺼진다.
class _RightsCheck extends StatelessWidget {
  const _RightsCheck({required this.checked, required this.onTap});

  final bool checked;
  final VoidCallback onTap;

  /// 실제 앱 체크 그림과 같은 선(24칸, 선 3.4, 둥근 끝).
  static const _checkSvg =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>';

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      checked: checked,
      label: BlogImportText.rightsCheck,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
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
                            ? DemoSvg(_checkSvg, color: c.onAccent, size: 12)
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
